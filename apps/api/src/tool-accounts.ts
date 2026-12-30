import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import {
  discoverOAuthServerInfo,
  exchangeAuthorization,
  OAuthError,
  refreshAuthorization,
  registerClient,
  startAuthorization,
  type AuthorizationServerMetadata,
  type FetchLike,
  type OAuthClientInformation,
  type OAuthTokens,
} from '@modelcontextprotocol/client'
import { constraintOf, type Database } from './database.ts'
import { organizationTool, toolAccount, toolClient, toolLink } from './schema.ts'
import type { SecretBox } from './secret-box.ts'
import { ToolError, type ToolClient } from './tool-client.ts'
import { addressOf, type Tool, type ToolClients } from './tools/tool.ts'

/** Page de Regissia où l'application renvoie la personne. */
export const RETURN_PATH = '/outils/retour'
const LINK_DURATION = 10 * 60_000
// Sous le délai des requêtes en base : une autre demande peut attendre la fin d'un renouvellement.
const FETCH_TIMEOUT = 8_000
/** Un accès est renouvelé un peu avant sa fin. */
const MARGIN = 60_000

export type ToolServices = {
  db: Database
  catalog: Map<string, Tool>
  client: ToolClient
  /** Propre aux outils : il n'ouvre pas les clés d'API. */
  secretBox: SecretBox
  clients: ToolClients
  appUrl: string
  testUrl: string | undefined
  /** Journal : reçoit la raison d'un échec, sans accès ni message de l'application. */
  logFailure: (tool: string, error: unknown) => void
}
export type Owner = { organizationId: string; userId: string }

/** `client` : inscription qui a obtenu ces accès, si elle a été faite à la demande. */
type Tokens = { access: string; refresh?: string; expiresAt?: number; client?: OAuthClientInformation }
type Server = {
  url: string
  metadata: AuthorizationServerMetadata | undefined
  resource: string | undefined
  /** Adresse où annuler un accès, si l'éditeur en a une. */
  revocation: string | undefined
}
/** Absente d'une des deux formes que la bibliothèque donne à cette description. */
const revocationOf = (metadata: AuthorizationServerMetadata | undefined) => {
  const address = metadata && 'revocation_endpoint' in metadata ? metadata.revocation_endpoint : undefined
  return typeof address === 'string' ? address : undefined
}

const accountOf = ({ organizationId, userId }: Owner, tool: string) =>
  and(eq(toolAccount.organizationId, organizationId), eq(toolAccount.userId, userId), eq(toolAccount.tool, tool))

const hashOf = (state: string) => createHash('sha256').update(state).digest('hex')
const limitedFetch: FetchLike = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT) })

export const isConfigured = ({ clients }: Pick<ToolServices, 'clients'>, { access }: Tool) =>
  access.kind === 'registration' || clients[access.client] !== undefined

export async function isActive(db: Pick<Database, 'select'>, organizationId: string, tool: string) {
  const [found] = await db
    .select({ tool: organizationTool.tool })
    .from(organizationTool)
    .where(and(eq(organizationTool.organizationId, organizationId), eq(organizationTool.tool, tool)))
  return found !== undefined
}

/** Adresses où demander, échanger et annuler un accès. */
async function serverOf({ testUrl }: ToolServices, tool: Tool): Promise<Server> {
  if (tool.access.kind === 'registration') {
    const found = await discoverOAuthServerInfo(addressOf(tool.url, testUrl), { fetchFn: limitedFetch })
    return {
      url: found.authorizationServerUrl,
      metadata: found.authorizationServerMetadata,
      resource: found.resourceMetadata?.resource,
      revocation: revocationOf(found.authorizationServerMetadata),
    }
  }
  const { server } = tool.access
  const metadata = {
    ...server,
    authorization_endpoint: addressOf(server.authorization_endpoint, testUrl),
    token_endpoint: addressOf(server.token_endpoint, testUrl),
  }
  const revocation = revocationOf(server)
  return { url: server.issuer, metadata, resource: undefined, revocation: revocation && addressOf(revocation, testUrl) }
}

/** Inscription de Regissia chez l'éditeur, faite une seule fois pour toute l'application. */
async function clientOf(services: ToolServices, tool: Tool, { url, metadata }: Server): Promise<OAuthClientInformation> {
  const { db, secretBox, clients, appUrl } = services
  if (tool.access.kind === 'settings') {
    const { clientId, clientSecret } = clients[tool.access.client]!
    return { client_id: clientId, client_secret: clientSecret }
  }
  const redirectUri = appUrl + RETURN_PATH
  const [known] = await db.select().from(toolClient).where(eq(toolClient.tool, tool.id))
  const kept = known && tryOpen<{ redirectUri: string; client: OAuthClientInformation }>(secretBox, known.encryptedClient, tool.id)
  // Une inscription ne vaut que pour l'adresse de retour déclarée.
  if (kept?.redirectUri === redirectUri) return kept.client
  const registered = await registerClient(url, {
    ...(metadata && { metadata }),
    clientMetadata: {
      client_name: 'Regissia',
      client_uri: appUrl,
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    fetchFn: limitedFetch,
  })
  const client = {
    client_id: registered.client_id,
    ...(registered.client_secret && { client_secret: registered.client_secret }),
  }
  const values = { encryptedClient: secretBox.seal(JSON.stringify({ redirectUri, client }), tool.id), createdAt: new Date() }
  await db.insert(toolClient).values({ tool: tool.id, ...values }).onConflictDoUpdate({ target: toolClient.tool, set: values })
  return client
}

function tryOpen<T>(secretBox: SecretBox, box: Buffer, owner: string): T | undefined {
  try {
    return JSON.parse(secretBox.open(box, owner)) as T
  } catch {
    // CONNECTOR_SECRET a changé.
    return undefined
  }
}

/** Commence une liaison. `url` est la page de l'application où la personne donne son accord. */
export async function startLink(
  services: ToolServices,
  { organizationId, userId }: Owner,
  toolId: string,
): Promise<{ status: 'ok'; url: string } | { status: 'not_found' | 'tool_inactive' | 'tool_unavailable' }> {
  const { db, catalog, secretBox, appUrl } = services
  const tool = catalog.get(toolId)
  if (!tool) return { status: 'not_found' }
  if (!isConfigured(services, tool) || !(await isActive(db, organizationId, toolId))) return { status: 'tool_inactive' }
  const state = randomBytes(32).toString('base64url')
  let started: Awaited<ReturnType<typeof startAuthorization>>
  let client: OAuthClientInformation
  try {
    const server = await serverOf(services, tool)
    client = await clientOf(services, tool, server)
    started = await startAuthorization(server.url, {
      ...(server.metadata && { metadata: server.metadata }),
      clientInformation: client,
      redirectUrl: appUrl + RETURN_PATH,
      state,
      ...(tool.access.kind === 'settings' && { scope: tool.access.scopes.join(' ') }),
      ...(server.resource && { resource: server.resource }),
    })
  } catch (error) {
    services.logFailure(toolId, error)
    return { status: 'tool_unavailable' }
  }
  const { authorizationUrl, codeVerifier } = started
  if (tool.access.kind === 'settings') {
    for (const [name, value] of Object.entries(tool.access.parameters)) authorizationUrl.searchParams.set(name, value)
  }
  const stateHash = hashOf(state)
  try {
    await db.insert(toolLink).values({
      stateHash,
      organizationId,
      userId,
      tool: toolId,
      encryptedVerifier: secretBox.seal(JSON.stringify({ codeVerifier, client }), stateHash),
      expiresAt: new Date(Date.now() + LINK_DURATION),
    })
  } catch (error) {
    // Désactivé entre-temps.
    if (constraintOf(error) === 'tool_link_tool_fk') return { status: 'tool_inactive' }
    throw error
  }
  return { status: 'ok', url: authorizationUrl.href }
}

export type LinkAnswer = { state: string; code?: string; error?: string; iss?: string }
export type FinishStatus = 'tool_inactive' | 'link_expired' | 'access_denied' | 'missing_scope' | 'tool_unavailable'

/** Termine une liaison, au retour de l'application. Ne sert qu'une fois, à la personne et dans l'organisation du départ. */
export async function finishLink(
  services: ToolServices,
  owner: Owner,
  { state, code, iss }: LinkAnswer,
): Promise<{ status: 'ok'; tool: string } | { status: FinishStatus; tool?: string }> {
  const { db, catalog, secretBox, appUrl } = services
  const { organizationId, userId } = owner
  const stateHash = hashOf(state)
  const [link] = await db
    .delete(toolLink)
    .where(and(eq(toolLink.stateHash, stateHash), eq(toolLink.organizationId, organizationId), eq(toolLink.userId, userId)))
    .returning()
  const tool = link && catalog.get(link.tool)
  const opened = link && tryOpen<{ codeVerifier: string; client: OAuthClientInformation }>(secretBox, link.encryptedVerifier, stateHash)
  if (!tool || !opened || link.expiresAt.getTime() < Date.now()) return { status: 'link_expired' }
  if (!code) return { status: 'access_denied', tool: tool.id }

  const { access } = tool
  let received: OAuthTokens
  let tokens: Tokens
  try {
    const server = await serverOf(services, tool)
    received = await exchangeAuthorization(server.url, {
      ...(server.metadata && { metadata: server.metadata }),
      clientInformation: opened.client,
      authorizationCode: code,
      ...(iss !== undefined && { iss }),
      codeVerifier: opened.codeVerifier,
      redirectUri: appUrl + RETURN_PATH,
      ...(server.resource && { resource: server.resource }),
      fetchFn: limitedFetch,
    })
    tokens = tokensFrom(received, access.kind === 'registration' ? opened.client : undefined)
  } catch (error) {
    services.logFailure(tool.id, error)
    // L'éditeur a oublié l'inscription de Regissia : elle sera refaite à la prochaine liaison.
    if (codeOf(error) === 'invalid_client') await db.delete(toolClient).where(eq(toolClient.tool, tool.id))
    return { status: 'tool_unavailable', tool: tool.id }
  }
  if (access.kind === 'settings') {
    const granted = received.scope?.split(' ') ?? []
    if (!access.scopes.every((scope) => granted.includes(scope))) {
      await revoke(services, owner, tool, tokens)
      return { status: 'missing_scope', tool: tool.id }
    }
  }

  const label = await readLabel(services, tool, tokens.access)
  const id = randomUUID()
  const values = {
    id,
    label,
    encryptedTokens: secretBox.seal(JSON.stringify(tokens), id),
    status: 'linked' as const,
    linkedAt: new Date(),
  }
  try {
    await db
      .insert(toolAccount)
      .values({ organizationId, userId, tool: tool.id, ...values })
      .onConflictDoUpdate({ target: [toolAccount.organizationId, toolAccount.userId, toolAccount.tool], set: values })
  } catch (error) {
    if (constraintOf(error) !== 'tool_account_tool_fk') throw error
    // Désactivé pendant que la personne donnait son accord.
    await revoke(services, owner, tool, tokens)
    return { status: 'tool_inactive', tool: tool.id }
  }
  return { status: 'ok', tool: tool.id }
}

function tokensFrom(received: OAuthTokens, client: OAuthClientInformation | undefined, previous?: Tokens): Tokens {
  const refresh = received.refresh_token ?? previous?.refresh
  return {
    access: received.access_token,
    ...(refresh !== undefined && { refresh }),
    ...(received.expires_in !== undefined && { expiresAt: Date.now() + received.expires_in * 1_000 }),
    ...(client && { client }),
  }
}

const codeOf = (error: unknown) => (error instanceof OAuthError ? error.code : undefined)

/** Aide la personne à reconnaître son compte. Un échec n'empêche pas de le relier. */
async function readLabel({ testUrl }: ToolServices, { account }: Tool, token: string): Promise<string | null> {
  if (!account) return null
  try {
    const response = await limitedFetch(addressOf(account.url, testUrl), {
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
    })
    const label = response.ok ? account.read(await response.json()) : undefined
    return typeof label === 'string' ? label.replace(/\p{Cc}/gu, '').slice(0, 200).toWellFormed() || null : null
  } catch {
    return null
  }
}

type Row = typeof toolAccount.$inferSelect
const markToRelink = (db: Pick<Database, 'update'>, id: string) =>
  db.update(toolAccount).set({ status: 'to_relink' }).where(eq(toolAccount.id, id))

/**
 * Accès valable d'une personne, renouvelé s'il le faut. `refused` : accès que l'application vient de
 * refuser. Un renouvellement remplace le précédent : un verrou garantit qu'il n'est jamais demandé deux fois.
 */
async function accessOf(services: ToolServices, owner: Owner, tool: Tool, refused?: string): Promise<string> {
  const { db, secretBox } = services
  const usable = (row: Row | undefined) => {
    if (row?.status !== 'linked') return undefined
    const tokens = tryOpen<Tokens>(secretBox, row.encryptedTokens, row.id)
    const fresh = tokens && tokens.access !== refused && (tokens.expiresAt === undefined || tokens.expiresAt - MARGIN > Date.now())
    return { tokens, fresh }
  }
  const [row] = await db.select().from(toolAccount).where(accountOf(owner, tool.id))
  const current = usable(row)
  if (current?.fresh) return current.tokens!.access
  if (!current) throw new ToolError('unauthorized')

  const access = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(toolAccount).where(accountOf(owner, tool.id)).for('update')
    const found = usable(locked)
    if (!locked || !found) return undefined
    // Renouvelé par une autre demande pendant l'attente.
    if (found.fresh) return found.tokens!.access
    if (!found.tokens?.refresh) {
      await markToRelink(tx, locked.id)
      return undefined
    }
    try {
      const server = await serverOf(services, tool)
      const received = await refreshAuthorization(server.url, {
        ...(server.metadata && { metadata: server.metadata }),
        clientInformation: found.tokens.client ?? (await clientOf(services, tool, server)),
        refreshToken: found.tokens.refresh,
        ...(server.resource && { resource: server.resource }),
        fetchFn: limitedFetch,
      })
      const tokens = tokensFrom(received, found.tokens.client, found.tokens)
      await tx
        .update(toolAccount)
        .set({ encryptedTokens: secretBox.seal(JSON.stringify(tokens), locked.id) })
        .where(eq(toolAccount.id, locked.id))
      return tokens.access
    } catch (error) {
      services.logFailure(tool.id, error)
      const code = codeOf(error)
      if (code !== 'invalid_grant' && code !== 'invalid_client') throw new ToolError('unavailable')
      await markToRelink(tx, locked.id)
      return undefined
    }
  })
  if (!access) throw new ToolError('unauthorized')
  return access
}

/** Utilise le compte d'une personne. Un accès refusé avant d'avoir rien fait est renouvelé une fois. */
export async function withAccount<T>(
  services: ToolServices,
  owner: Owner,
  tool: Tool,
  use: (token: string) => Promise<T>,
): Promise<T> {
  const token = await accessOf(services, owner, tool)
  const isRefusal = (error: unknown) => error instanceof ToolError && error.failure === 'unauthorized'
  try {
    return await use(token)
  } catch (error) {
    if (!isRefusal(error)) throw error
  }
  const renewed = await accessOf(services, owner, tool, token)
  try {
    return await use(renewed)
  } catch (error) {
    if (isRefusal(error)) await services.db.update(toolAccount).set({ status: 'to_relink' }).where(accountOf(owner, tool.id))
    throw error
  }
}

/** Comptes de la personne dans l'organisation affichée. Personne d'autre ne les voit. */
export async function listAccounts({ db, catalog }: ToolServices, { organizationId, userId }: Owner) {
  const rows = await db
    .select({ tool: toolAccount.tool, label: toolAccount.label, status: toolAccount.status, linkedAt: toolAccount.linkedAt })
    .from(toolAccount)
    .where(and(eq(toolAccount.organizationId, organizationId), eq(toolAccount.userId, userId)))
  return rows
    .map((row) => ({ ...row, name: catalog.get(row.tool)?.name ?? row.tool, icon: catalog.get(row.tool)?.icon ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

export async function listActions(services: ToolServices, owner: Owner, toolId: string) {
  const { db, catalog, client } = services
  const tool = catalog.get(toolId)
  if (!tool) return { status: 'not_found' as const }
  if (!(await isActive(db, owner.organizationId, toolId))) return { status: 'tool_inactive' as const }
  const [row] = await db.select({ status: toolAccount.status }).from(toolAccount).where(accountOf(owner, toolId))
  if (!row) return { status: 'not_linked' as const }
  try {
    const actions = await withAccount(services, owner, tool, (token) => client.list(tool, token))
    return { status: 'ok' as const, actions: actions.map(({ schema: _schema, ...action }) => action) }
  } catch (error) {
    if (!(error instanceof ToolError)) throw error
    services.logFailure(toolId, error)
    return { status: error.failure === 'unauthorized' ? ('to_relink' as const) : ('tool_unavailable' as const) }
  }
}

/** Retire un compte. `revoked` : l'accès est aussi annulé chez l'éditeur. */
export async function removeAccount(services: ToolServices, owner: Owner, toolId: string) {
  const { db, catalog, secretBox } = services
  const [row] = await db.delete(toolAccount).where(accountOf(owner, toolId)).returning()
  if (!row) return { status: 'not_found' as const }
  const tool = catalog.get(toolId)
  const tokens = tryOpen<Tokens>(secretBox, row.encryptedTokens, row.id)
  const revoked = tool && tokens ? await revoke(services, owner, tool, tokens) : false
  return { status: 'ok' as const, revoked, manageUrl: tool?.manageUrl ?? null }
}

/** Annule un accès chez l'éditeur, s'il le permet. */
async function revoke(services: ToolServices, { userId }: Owner, tool: Tool, tokens: Tokens): Promise<boolean> {
  const { db, catalog } = services
  if (tool.access.kind === 'settings') {
    // Google annule d'un coup tous les accès donnés à Regissia : pas tant qu'un autre outil s'en sert.
    const { client } = tool.access
    const siblings = [...catalog.values()].filter(({ access }) => access.kind === 'settings' && access.client === client)
    const others = await db.$count(
      toolAccount,
      and(eq(toolAccount.userId, userId), inArray(toolAccount.tool, siblings.map(({ id }) => id))),
    )
    if (others > 0) return false
  }
  try {
    const { revocation } = await serverOf(services, tool)
    if (!revocation) return false
    const response = await limitedFetch(revocation, {
      method: 'POST',
      redirect: 'error',
      body: new URLSearchParams({
        token: tokens.refresh ?? tokens.access,
        ...(tokens.client && { client_id: tokens.client.client_id }),
        ...(tokens.client?.client_secret && { client_secret: tokens.client.client_secret }),
      }),
    })
    return response.ok
  } catch (error) {
    services.logFailure(tool.id, error)
    return false
  }
}
