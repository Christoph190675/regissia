import { and, asc, eq, sql } from 'drizzle-orm'
import type { Catalog, Described } from './components.ts'
import { choice, present } from './connectors.ts'
import { cleanText } from './context.ts'
import type { Database } from './database.ts'
import { cleanMissionAnswers, composeMission, isComplete, type MissionAnswers } from './mission.ts'
import { assistant, assistantUpload, connector, workspace } from './schema.ts'
import { buildSkill, fingerprintOf, type SkillSource } from './skill.ts'
import { readContext } from './workspaces.ts'

export const MAX_ASSISTANTS = 100

export type AssistantInput = {
  name: string
  description: string
  connectorId: string | null
  answers: MissionAnswers
  /** Texte corrigé à la main, ou rien pour garder le texte composé. */
  mission: string | null
}
export type AssistantRefusal = 'not_found' | 'name_taken' | 'missing_answer' | 'too_many_assistants'

type Row = typeof assistant.$inferSelect
type Upload = typeof assistantUpload.$inferSelect

const answersOf = (row: Row): MissionAnswers => ({
  when: row.answerWhen,
  task: row.answerTask,
  result: row.answerResult,
  sources: row.answerSources,
  storage: row.answerStorage,
  delivery: row.answerDelivery,
})
const missionOf = (row: Row) => row.mission ?? composeMission(answersOf(row))

export const skillSourceOf = (row: Row, context: string): SkillSource => ({
  id: row.id,
  name: row.name,
  description: row.description,
  when: row.answerWhen,
  context,
  mission: missionOf(row),
})

/**
 * État de l'envoi vers le connecteur actuel. Envoyé seulement ailleurs, l'assistant est à renvoyer.
 * `component` : IA de ce connecteur. Certaines reçoivent l'assistant à chaque lancement.
 */
export function uploadStateOf(row: Row, context: string, uploads: Upload[], component: Described | undefined) {
  if (component?.keepsAssistants === false) return { state: 'not_needed' as const, uploadedAt: null }
  const own = uploads.filter(({ assistantId }) => assistantId === row.id)
  const current = own.find(({ connectorId }) => connectorId === row.connectorId)
  if (!current) return { state: own.length > 0 ? ('outdated' as const) : ('never' as const), uploadedAt: null }
  const content = buildSkill(skillSourceOf(row, context), current.skillName)
  return {
    state: fingerprintOf(content) === current.fingerprint ? ('up_to_date' as const) : ('outdated' as const),
    uploadedAt: current.uploadedAt,
  }
}

/** Assistants d'un espace, ou rien si l'espace n'est pas dans l'organisation. */
export async function listAssistants(db: Database, catalog: Catalog, organizationId: string, workspaceId: string) {
  const context = await readContext(db, organizationId, workspaceId)
  if (!context) return undefined
  const here = and(eq(assistant.organizationId, organizationId), eq(assistant.workspaceId, workspaceId))
  const rows = await db
    .select({ row: assistant, connectorName: connector.name, provider: connector.provider, providerApp: connector.providerApp })
    .from(assistant)
    .leftJoin(connector, eq(connector.id, assistant.connectorId))
    .where(here)
    .orderBy(asc(sql`lower(${assistant.name})`))
  const uploads = await db
    .select({ upload: assistantUpload })
    .from(assistantUpload)
    .innerJoin(assistant, eq(assistant.id, assistantUpload.assistantId))
    .where(here)
  const components = await catalog.list(organizationId)
  return rows.map(({ row, connectorName, provider, providerApp }) => {
    const component = components.find((one) => one.provider === provider)
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      connectorName,
      app: component?.app ?? providerApp,
      icon: component?.icon ?? null,
      upload: uploadStateOf(
        row,
        context.instructions,
        uploads.map(({ upload }) => upload),
        component,
      ),
    }
  })
}

/** Assistant enregistré, avec le contexte actuel de son espace. */
export async function findAssistant(db: Database, organizationId: string, id: string) {
  const [found] = await db
    .select({ row: assistant, workspaceName: workspace.name })
    .from(assistant)
    .innerJoin(workspace, eq(workspace.id, assistant.workspaceId))
    .where(and(eq(assistant.organizationId, organizationId), eq(assistant.id, id)))
  const context = found && (await readContext(db, organizationId, found.row.workspaceId))
  return context && { ...found, context }
}

/** Tout ce qu'affiche la page d'un assistant. */
export async function readAssistant(db: Database, catalog: Catalog, organizationId: string, id: string) {
  const found = await findAssistant(db, organizationId, id)
  if (!found) return undefined
  const { row, workspaceName, context } = found
  const uploads = await db.select().from(assistantUpload).where(eq(assistantUpload.assistantId, id))
  const [used] = row.connectorId
    ? await db
        .select(choice)
        .from(connector)
        .where(eq(connector.id, row.connectorId))
    : []
  const components = await catalog.list(organizationId)
  const component = components.find(({ provider }) => provider === used?.provider)
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    workspace: { id: row.workspaceId, name: workspaceName },
    context: { text: context.instructions, complete: context.complete },
    answers: answersOf(row),
    mission: missionOf(row),
    /** Texte composé avec ces réponses, si la mission a été corrigée à la main. */
    correctedFrom: row.mission === null ? null : composeMission(answersOf(row)),
    connector: used
      ? { ...present(used, components), company: component?.company ?? used.providerApp, notice: component?.notice ?? null }
      : null,
    upload: uploadStateOf(row, context.instructions, uploads, component),
  }
}

export async function createAssistant(
  db: Database,
  organizationId: string,
  workspaceId: string,
  input: AssistantInput,
): Promise<{ status: 'ok'; id: string } | { status: AssistantRefusal }> {
  const content = missionColumns(input)
  if (!content) return { status: 'missing_answer' }
  return refusing(() =>
    db.transaction(async (tx) => {
      // Un seul ajout à la fois dans un espace, pour compter sans erreur.
      const [space] = await tx
        .select({ id: workspace.id })
        .from(workspace)
        .where(and(eq(workspace.organizationId, organizationId), eq(workspace.id, workspaceId)))
        .for('update')
      if (!space) return { status: 'not_found' }
      if ((await tx.$count(assistant, eq(assistant.workspaceId, workspaceId))) >= MAX_ASSISTANTS) {
        return { status: 'too_many_assistants' }
      }
      const [created] = await tx
        .insert(assistant)
        .values({
          organizationId,
          workspaceId,
          name: cleanText(input.name),
          description: cleanText(input.description),
          connectorId: input.connectorId,
          ...content,
        })
        .returning({ id: assistant.id })
      return { status: 'ok', id: created!.id }
    }),
  )
}

/** Change ce qui est donné et rien d'autre. Les réponses et la mission vont ensemble. */
export async function updateAssistant(
  db: Database,
  organizationId: string,
  id: string,
  change: Partial<AssistantInput>,
): Promise<{ status: 'ok' | AssistantRefusal }> {
  const { name, description, connectorId, answers, mission = null } = change
  const content = answers && missionColumns({ answers, mission })
  if (answers && !content) return { status: 'missing_answer' }
  return refusing(async () => {
    const updated = await db
      .update(assistant)
      .set({
        ...content,
        ...(name !== undefined && { name: cleanText(name) }),
        ...(description !== undefined && { description: cleanText(description) }),
        ...(connectorId !== undefined && { connectorId }),
      })
      .where(and(eq(assistant.organizationId, organizationId), eq(assistant.id, id)))
      .returning({ id: assistant.id })
    return { status: updated.length > 0 ? 'ok' : 'not_found' }
  })
}

export async function deleteAssistant(db: Database, organizationId: string, id: string) {
  const deleted = await db
    .delete(assistant)
    .where(and(eq(assistant.organizationId, organizationId), eq(assistant.id, id)))
    .returning({ id: assistant.id })
  return { status: deleted.length > 0 ? ('ok' as const) : ('not_found' as const) }
}

function missionColumns(input: Pick<AssistantInput, 'answers' | 'mission'>) {
  const answers = cleanMissionAnswers(input.answers)
  if (!isComplete(answers)) return undefined
  const written = input.mission === null ? null : cleanText(input.mission)
  return {
    answerWhen: answers.when,
    answerTask: answers.task,
    answerResult: answers.result,
    answerSources: answers.sources,
    answerStorage: answers.storage,
    answerDelivery: answers.delivery,
    mission: written === composeMission(answers) ? null : written,
  }
}

/** Traduit les refus de la base. Un connecteur d'une autre organisation est « introuvable ». */
async function refusing<T>(change: () => Promise<T>): Promise<T | { status: 'name_taken' | 'not_found' }> {
  try {
    return await change()
  } catch (error) {
    const constraint = constraintOf(error)
    if (constraint === 'assistant_name_unique') return { status: 'name_taken' }
    if (constraint === 'assistant_connector_fk') return { status: 'not_found' }
    throw error
  }
}

/** Règle de la base qui a refusé un enregistrement. */
export const constraintOf = (error: unknown) =>
  error instanceof Error ? (error.cause as { constraint?: string } | undefined)?.constraint : undefined
