import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, sql } from 'drizzle-orm'
import { constraintOf } from './assistants.ts'
import { cleanText } from './context.ts'
import type { Database } from './database.ts'
import type { OpenProvider, ProviderName } from './providers/index.ts'
import { ProviderError, type Model } from './providers/provider.ts'
import { assistant, assistantUpload, connector, organization } from './schema.ts'
import type { SecretBox } from './secret-box.ts'

export const MAX_CONNECTORS = 20

export type ConnectorStatus =
  | 'ok'
  | 'not_found'
  | 'name_taken'
  | 'invalid_key'
  | 'unknown_model'
  | 'too_many_connectors'
  | 'provider_unavailable'
type Result = { status: ConnectorStatus }
type ConnectorRow = typeof connector.$inferSelect
export type ConnectorTools = {
  db: Database
  secretBox: SecretBox
  openProvider: OpenProvider
  /** Journal : reçoit la raison d'un échec, sans clé ni message d'origine. */
  logFailure: (error: ProviderError) => void
}

const byId = (organizationId: string, id: string) =>
  and(eq(connector.organizationId, organizationId), eq(connector.id, id))

/** Ce que voit un ADMIN. La clé, même chiffrée, n'en fait pas partie. */
export async function listConnectors(db: Database, organizationId: string) {
  return db
    .select({
      id: connector.id,
      name: connector.name,
      provider: connector.provider,
      model: connector.model,
      modelLabel: connector.modelLabel,
      keyHint: connector.keyHint,
      status: connector.status,
      checkedAt: connector.checkedAt,
      assistants: count(assistant.id),
    })
    .from(connector)
    .leftJoin(assistant, eq(assistant.connectorId, connector.id))
    .where(eq(connector.organizationId, organizationId))
    .groupBy(connector.id)
    .orderBy(asc(sql`lower(${connector.name})`))
}

/** Ce que voit une personne qui choisit un connecteur. */
export const listChoices = (db: Database, organizationId: string) =>
  db
    .select({
      id: connector.id,
      name: connector.name,
      provider: connector.provider,
      modelLabel: connector.modelLabel,
      status: connector.status,
    })
    .from(connector)
    .where(eq(connector.organizationId, organizationId))
    .orderBy(asc(sql`lower(${connector.name})`))

export async function findConnector(db: Database, organizationId: string, id: string) {
  const [found] = await db.select().from(connector).where(byId(organizationId, id))
  return found
}

/** IA prête à l'emploi avec la clé d'un connecteur. Si CONNECTOR_SECRET a changé, la clé est à ressaisir. */
export function openConnector({ secretBox, openProvider }: ConnectorTools, row: ConnectorRow) {
  let key: string
  try {
    key = secretBox.open(row.encryptedKey, row.id)
  } catch {
    throw new ProviderError('invalid_key', { code: 'unreadable_key' })
  }
  return openProvider(row.provider, key)
}

export const markToCheck = (db: Database, id: string) =>
  db.update(connector).set({ status: 'to_check', checkedAt: new Date() }).where(eq(connector.id, id))

/** Modèles proposés pour cette clé, qui n'est pas enregistrée. */
export async function listModels(tools: ConnectorTools, provider: ProviderName, key: string) {
  return attempt(tools, async () => ({
    status: 'ok' as const,
    models: await tools.openProvider(provider, key).listModels(),
  }))
}

export async function listModelsOf(tools: ConnectorTools, organizationId: string, id: string) {
  const row = await findConnector(tools.db, organizationId, id)
  if (!row) return { status: 'not_found' as const }
  return attempt(tools, async () => ({
    status: 'ok' as const,
    models: await openConnector(tools, row).listModels(),
  }))
}

/** La clé et le modèle sont vérifiés auprès de l'IA avant d'être enregistrés. */
export async function createConnector(
  tools: ConnectorTools,
  organizationId: string,
  input: { name: string; provider: ProviderName; key: string; model: string },
): Promise<Result> {
  const { db, secretBox } = tools
  const available = await listModels(tools, input.provider, input.key)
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
        ...keyColumns(secretBox, id, input.key),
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
  const { db, secretBox, openProvider } = tools
  const row = await findConnector(db, organizationId, id)
  if (!row) return { status: 'not_found' }
  const { name, key, model: wanted = row.model } = change

  return attempt(tools, async () => {
    const verifies = key !== undefined || change.model !== undefined
    const provider = key === undefined ? undefined : openProvider(row.provider, key)
    let model: Model | undefined
    if (verifies) {
      const models = await (provider ?? openConnector(tools, row)).listModels()
      model = models.find((candidate) => candidate.id === wanted)
      if (!model) return { status: 'unknown_model' }
    }
    // Une clé d'un autre compte ne voit pas les assistants déjà envoyés : ils seront à renvoyer.
    const [sent] = provider
      ? await db.select().from(assistantUpload).where(eq(assistantUpload.connectorId, id)).limit(1)
      : []
    const lost = provider && sent ? !(await provider.exists(sent.remoteId)) : false

    return refusingName(() =>
      db.transaction(async (tx) => {
        const updated = await tx
          .update(connector)
          .set({
            updatedAt: new Date(),
            ...(name !== undefined && { name: cleanText(name) }),
            ...(key !== undefined && keyColumns(secretBox, id, key)),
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
  const available = await attempt(tools, async () => ({
    status: 'ok' as const,
    models: await openConnector(tools, row).listModels(),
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

const keyColumns = (secretBox: SecretBox, id: string, key: string) => ({
  encryptedKey: secretBox.seal(key, id),
  keyHint: key.slice(-4),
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
