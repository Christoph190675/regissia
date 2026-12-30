import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, exists, sql } from 'drizzle-orm'
import type { Catalog, Described, Usable } from './components.ts'
import { cleanText } from './context.ts'
import { constraintOf, type Database } from './database.ts'
import { ProviderError, type Model } from './providers/provider.ts'
import { assistant, assistantTool, assistantUpload, connector, organization } from './schema.ts'
import type { SecretBox } from './secret-box.ts'

export const MAX_CONNECTORS = 20

export type ConnectorStatus =
  | 'ok'
  | 'not_found'
  | 'name_taken'
  | 'invalid_key'
  | 'unknown_model'
  | 'too_many_connectors'
  | 'unknown_provider'
  | Unusable
  | 'provider_unavailable'
/** Le composant du connecteur a disparu, ou peut joindre une adresse que sa clé n'a pas acceptée. */
export type Unusable = 'unsupported' | 'key_to_renew'
type Result = { status: ConnectorStatus }
type ConnectorRow = typeof connector.$inferSelect
export type ConnectorTools = {
  db: Database
  secretBox: SecretBox
  catalog: Catalog
  /** Journal : reçoit la raison d'un échec, sans clé ni message d'origine. */
  logFailure: (error: ProviderError) => void
}

const byId = (organizationId: string, id: string) =>
  and(eq(connector.organizationId, organizationId), eq(connector.id, id))

type Stored = Pick<ConnectorRow, 'provider' | 'providerApp' | 'acceptedHosts' | 'status'>

function problemOf({ acceptedHosts }: Pick<Stored, 'acceptedHosts'>, component: Described | undefined) {
  if (!component) return 'unsupported' as const
  const accepted = component.hosts?.every((host) => acceptedHosts?.includes(host)) ?? true
  return accepted ? undefined : ('key_to_renew' as const)
}

/** Ajoute les noms et la nature de l'IA à un connecteur, et l'état qui en dépend. */
export function present<T extends Stored & { model: string }>(row: T, components: Described[]) {
  const component = components.find(({ provider }) => provider === row.provider)
  const { providerApp, acceptedHosts: _hosts, ...rest } = row
  return {
    ...rest,
    app: component?.app ?? providerApp,
    icon: component?.icon ?? null,
    installed: component ? component.hosts !== null : false,
    status: problemOf(row, component) ?? row.status,
    usesTools: component?.usesTools(row.model) ?? false,
  }
}

/** Ce que voit un ADMIN. La clé, même chiffrée, n'en fait pas partie. */
export async function listConnectors({ db, catalog }: ConnectorTools, organizationId: string) {
  const rows = await db
    .select({
      id: connector.id,
      name: connector.name,
      provider: connector.provider,
      providerApp: connector.providerApp,
      acceptedHosts: connector.acceptedHosts,
      model: connector.model,
      modelLabel: connector.modelLabel,
      keyHint: connector.keyHint,
      status: connector.status,
      checkedAt: connector.checkedAt,
      assistants: count(assistant.id),
      assistantsWithTools: sql<number>`count(${assistant.id}) filter (where ${exists(
        db.select().from(assistantTool).where(eq(assistantTool.assistantId, assistant.id)),
      )})`.mapWith(Number),
    })
    .from(connector)
    .leftJoin(assistant, eq(assistant.connectorId, connector.id))
    .where(eq(connector.organizationId, organizationId))
    .groupBy(connector.id)
    .orderBy(asc(sql`lower(${connector.name})`))
  const components = await catalog.list(organizationId)
  return rows.map((row) => present(row, components))
}

/** Ce que voit une personne qui choisit un connecteur. */
export async function listChoices({ db, catalog }: ConnectorTools, organizationId: string) {
  const rows = await db
    .select(choice)
    .from(connector)
    .where(eq(connector.organizationId, organizationId))
    .orderBy(asc(sql`lower(${connector.name})`))
  const components = await catalog.list(organizationId)
  return rows.map((row) => present(row, components))
}

export const choice = {
  id: connector.id,
  name: connector.name,
  provider: connector.provider,
  providerApp: connector.providerApp,
  acceptedHosts: connector.acceptedHosts,
  model: connector.model,
  modelLabel: connector.modelLabel,
  status: connector.status,
}

export async function findConnector(db: Database, organizationId: string, id: string) {
  const [found] = await db.select().from(connector).where(byId(organizationId, id))
  return found
}

/** IA prête à l'emploi avec la clé d'un connecteur. Si CONNECTOR_SECRET a changé, la clé est à ressaisir. */
export function openConnector({ secretBox }: ConnectorTools, row: ConnectorRow, component: Usable) {
  let key: string
  try {
    key = secretBox.open(row.encryptedKey, row.id)
  } catch {
    throw new ProviderError('invalid_key', { code: 'unreadable_key' })
  }
  return component.open(key)
}

/** Composant d'un connecteur, ou ce qui empêche de s'en servir. */
export async function findUsable(
  { catalog }: ConnectorTools,
  row: ConnectorRow,
): Promise<{ status: 'ok'; component: Usable } | { status: Unusable }> {
  const component = await catalog.find(row.organizationId, row.provider)
  const problem = problemOf(row, component)
  return problem ? { status: problem } : { status: 'ok', component: component! }
}

export const markToCheck = (db: Database, id: string) =>
  db.update(connector).set({ status: 'to_check', checkedAt: new Date() }).where(eq(connector.id, id))

/** Modèles proposés pour cette clé, qui n'est pas enregistrée. */
export async function listModels(tools: ConnectorTools, organizationId: string, provider: string, key: string) {
  const component = await tools.catalog.find(organizationId, provider)
  if (!component) return { status: 'unknown_provider' as const }
  return modelsWith(tools, component, key)
}

const modelsWith = (tools: ConnectorTools, component: Usable, key: string) =>
  attempt(tools, async () => ({ status: 'ok' as const, models: describeModels(component, await component.open(key).listModels()) }))

const describeModels = (component: Usable, models: Model[]) =>
  models.map((model) => ({ ...model, usesTools: component.usesTools(model.id) }))

export async function listModelsOf(tools: ConnectorTools, organizationId: string, id: string) {
  const row = await findConnector(tools.db, organizationId, id)
  if (!row) return { status: 'not_found' as const }
  const usable = await findUsable(tools, row)
  if (usable.status !== 'ok') return usable
  return attempt(tools, async () => ({
    status: 'ok' as const,
    models: describeModels(usable.component, await openConnector(tools, row, usable.component).listModels()),
  }))
}

/** La clé et le modèle sont vérifiés auprès de l'IA avant d'être enregistrés. */
export async function createConnector(
  tools: ConnectorTools,
  organizationId: string,
  input: { name: string; provider: string; key: string; model: string },
): Promise<Result> {
  const { db, secretBox, catalog } = tools
  const component = await catalog.find(organizationId, input.provider)
  if (!component) return { status: 'unknown_provider' }
  const available = await modelsWith(tools, component, input.key)
  if (available.status !== 'ok') return available
  const model = available.models.find(({ id }) => id === input.model)
  if (!model) return { status: 'unknown_model' }

  return refusingName(() =>
    db.transaction(async (tx) => {
      // Un seul ajout à la fois par organisation, pour compter sans erreur.
      await tx
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.id, organizationId))
        .for('update')
      if ((await tx.$count(connector, eq(connector.organizationId, organizationId))) >= MAX_CONNECTORS) {
        return { status: 'too_many_connectors' }
      }
      const id = randomUUID()
      await tx.insert(connector).values({
        id,
        organizationId,
        name: cleanText(input.name),
        provider: input.provider,
        ...keyColumns(secretBox, id, input.key, component),
        ...connectedTo(model),
      })
      return { status: 'ok' }
    }),
  )
}

/** Change le nom, le modèle ou la clé. L'ancienne clé reste en place si la nouvelle est refusée. */
export async function updateConnector(
  tools: ConnectorTools,
  organizationId: string,
  id: string,
  change: { name?: string; key?: string; model?: string },
): Promise<Result> {
  const { db, secretBox, catalog } = tools
  const row = await findConnector(db, organizationId, id)
  if (!row) return { status: 'not_found' }
  const { name, key, model: wanted = row.model } = change
  const component = await catalog.find(organizationId, row.provider)
  if (!component) return { status: 'unsupported' }
  if (key === undefined && change.model !== undefined && problemOf(row, component)) return { status: 'key_to_renew' }

  return attempt(tools, async () => {
    const verifies = key !== undefined || change.model !== undefined
    const provider = key === undefined ? undefined : component.open(key)
    let model: Model | undefined
    if (verifies) {
      const models = await (provider ?? openConnector(tools, row, component)).listModels()
      model = models.find((candidate) => candidate.id === wanted)
      if (!model) return { status: 'unknown_model' }
    }
    // Une clé d'un autre compte ne voit pas les assistants déjà envoyés : ils seront à renvoyer.
    const storage = provider?.storage
    const [sent] = storage
      ? await db.select().from(assistantUpload).where(eq(assistantUpload.connectorId, id)).limit(1)
      : []
    const lost = storage && sent ? !(await storage.exists(sent.remoteId)) : false

    return refusingName(() =>
      db.transaction(async (tx) => {
        const updated = await tx
          .update(connector)
          .set({
            updatedAt: new Date(),
            ...(name !== undefined && { name: cleanText(name) }),
            ...(key !== undefined && keyColumns(secretBox, id, key, component)),
            ...(model && connectedTo(model)),
          })
          .where(byId(organizationId, id))
          .returning({ id: connector.id })
        if (lost) await tx.delete(assistantUpload).where(eq(assistantUpload.connectorId, id))
        return { status: updated.length > 0 ? 'ok' : 'not_found' }
      }),
    )
  })
}

/** Teste la clé et le modèle, et enregistre l'état trouvé. Une panne de l'IA ne le change pas. */
export async function checkConnector(
  tools: ConnectorTools,
  organizationId: string,
  id: string,
): Promise<Result> {
  const row = await findConnector(tools.db, organizationId, id)
  if (!row) return { status: 'not_found' }
  const usable = await findUsable(tools, row)
  if (usable.status !== 'ok') return usable
  const available = await attempt(tools, async () => ({
    status: 'ok' as const,
    models: await openConnector(tools, row, usable.component).listModels(),
  }))
  if (available.status === 'provider_unavailable') return available
  const model = available.status === 'ok' ? available.models.find(({ id }) => id === row.model) : undefined
  if (!model) {
    await markToCheck(tools.db, id)
    return { status: available.status === 'ok' ? 'unknown_model' : 'invalid_key' }
  }
  await tools.db.update(connector).set(connectedTo(model)).where(byId(organizationId, id))
  return { status: 'ok' }
}

export async function deleteConnector(db: Database, organizationId: string, id: string): Promise<Result> {
  const deleted = await db.delete(connector).where(byId(organizationId, id)).returning({ id: connector.id })
  return { status: deleted.length > 0 ? 'ok' : 'not_found' }
}

/** La clé ne servira qu'avec les adresses que le composant déclare maintenant. */
const keyColumns = (secretBox: SecretBox, id: string, key: string, { app, hosts }: Described) => ({
  encryptedKey: secretBox.seal(key, id),
  keyHint: key.slice(-4),
  providerApp: app,
  acceptedHosts: hosts,
})

const connectedTo = ({ id, label }: Model) => ({
  model: id,
  modelLabel: label,
  status: 'connected' as const,
  checkedAt: new Date(),
})

/** Traduit l'échec d'un appel à l'IA. */
export async function attempt<T>(
  { logFailure }: Pick<ConnectorTools, 'logFailure'>,
  call: () => Promise<T>,
): Promise<T | { status: 'invalid_key' | 'provider_unavailable' }> {
  try {
    return await call()
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error
    logFailure(error)
    return { status: error.failure === 'invalid_key' ? 'invalid_key' : 'provider_unavailable' }
  }
}

async function refusingName(change: () => Promise<Result>): Promise<Result> {
  try {
    return await change()
  } catch (error) {
    if (constraintOf(error) === 'connector_name_unique') return { status: 'name_taken' }
    throw error
  }
}
