import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Catalog, Described } from './components.ts'
import { isComplete, type Competence } from './competences.ts'
import { choice, present } from './connectors.ts'
import { cleanText } from './context.ts'
import { constraintOf, type Database } from './database.ts'
import { activeTools, incompatibilityOf, presentTool } from './organization-tools.ts'
import {
  assistant,
  assistantCompetence,
  assistantTool,
  assistantUpload,
  competence,
  connector,
  toolAccount,
  workspace,
} from './schema.ts'
import { buildAssistantSkill, fingerprintOf, type AssistantSource } from './skill.ts'
import { readContext } from './workspaces.ts'

export const MAX_ASSISTANTS = 100
export const MAX_COMPETENCES = 20
export const MAX_TOOLS = 5

export type AssistantToolInput = { tool: string; mode: 'read' | 'approve' }

export type AssistantInput = {
  name: string
  description: string
  connectorId: string | null
  competenceIds: string[]
  /** Absent : aucun outil à la création, aucun changement ensuite. */
  tools?: AssistantToolInput[]
}
export type AssistantRefusal = 'not_found' | 'name_taken' | 'unknown_competence' | 'unknown_tool' | 'too_many_assistants'

type Row = typeof assistant.$inferSelect
type Upload = typeof assistantUpload.$inferSelect

/** Assistant avec tout ce que son IA doit savoir. */
export const sourceOf = (row: Row, context: string, competences: Competence[], tools: AssistantSource['tools']): AssistantSource => ({
  id: row.id,
  name: row.name,
  description: row.description,
  context,
  competences,
  tools,
})

/** Outils de ces assistants, dans l'ordre du catalogue. Un outil retiré du catalogue garde son identifiant pour nom. */
async function toolsOf(db: Database, { tools: catalog }: Catalog, assistantIds: string[]) {
  const rows = await db.select().from(assistantTool).where(inArray(assistantTool.assistantId, assistantIds))
  const known = [...catalog.keys()]
  const rank = (tool: string) => (known.includes(tool) ? known.indexOf(tool) : known.length)
  const sorted = rows.sort((a, b) => rank(a.tool) - rank(b.tool) || a.tool.localeCompare(b.tool))
  return (id: string) =>
    sorted
      .filter(({ assistantId }) => assistantId === id)
      .map(({ tool, mode }) => ({ tool, mode, name: catalog.get(tool)?.name ?? tool }))
}

/** Compétences de ces assistants, dans l'ordre de leurs noms. */
async function competencesOf(db: Database, assistantIds: string[]) {
  const rows = await db
    .select({ assistantId: assistantCompetence.assistantId, competence })
    .from(assistantCompetence)
    .innerJoin(competence, eq(competence.id, assistantCompetence.competenceId))
    .where(inArray(assistantCompetence.assistantId, assistantIds))
    .orderBy(asc(sql`lower(${competence.name})`))
  return (id: string) => rows.filter(({ assistantId }) => assistantId === id).map((row) => row.competence)
}

/**
 * État de l'envoi vers le connecteur actuel. Envoyé seulement ailleurs, l'assistant est à renvoyer.
 * `component` : IA de ce connecteur. Certaines reçoivent l'assistant à chaque lancement.
 */
export function uploadStateOf(source: AssistantSource, connectorId: string | null, uploads: Upload[], component: Described | undefined) {
  if (component?.keepsAssistants === false) return { state: 'not_needed' as const, uploadedAt: null }
  const own = uploads.filter(({ assistantId }) => assistantId === source.id)
  const current = own.find((upload) => upload.connectorId === connectorId)
  if (!current) return { state: own.length > 0 ? ('outdated' as const) : ('never' as const), uploadedAt: null }
  const content = buildAssistantSkill(source, current.skillName)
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
  const competences = await competencesOf(db, rows.map(({ row }) => row.id))
  const tools = await toolsOf(db, catalog, rows.map(({ row }) => row.id))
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
        sourceOf(row, context.instructions, competences(row.id), tools(row.id)),
        row.connectorId,
        uploads.map(({ upload }) => upload),
        component,
      ),
    }
  })
}

/** Assistant enregistré, avec ses compétences et le contexte actuel de son espace. */
export async function findAssistant(db: Database, catalog: Catalog, organizationId: string, id: string) {
  const [found] = await db
    .select({ row: assistant, workspaceName: workspace.name })
    .from(assistant)
    .innerJoin(workspace, eq(workspace.id, assistant.workspaceId))
    .where(and(eq(assistant.organizationId, organizationId), eq(assistant.id, id)))
  const context = found && (await readContext(db, organizationId, found.row.workspaceId))
  if (!context) return undefined
  const competences = (await competencesOf(db, [id]))(id)
  const tools = (await toolsOf(db, catalog, [id]))(id)
  return { ...found, context, competences, tools, source: sourceOf(found.row, context.instructions, competences, tools) }
}

/** Tout ce qu'affiche la page d'un assistant. `userId` : pour dire si cette personne a relié son compte. */
export async function readAssistant(db: Database, catalog: Catalog, organizationId: string, id: string, userId: string) {
  const found = await findAssistant(db, catalog, organizationId, id)
  if (!found) return undefined
  const { row, workspaceName, context, competences, source } = found
  const active = await activeTools(db, organizationId)
  const accounts = await db
    .select({ tool: toolAccount.tool, status: toolAccount.status })
    .from(toolAccount)
    .where(and(eq(toolAccount.organizationId, organizationId), eq(toolAccount.userId, userId)))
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
    competences: competences.map((one) => ({
      id: one.id,
      name: one.name,
      description: one.description,
      complete: isComplete(one),
    })),
    tools: found.tools.map(({ tool: toolId, mode, name }) => {
      const tool = catalog.tools.get(toolId)
      const reason = tool && component && used ? (incompatibilityOf(tool, component, used.model) ?? null) : null
      return {
        tool: toolId,
        name,
        icon: tool?.icon ?? null,
        company: tool?.company ?? null,
        mode,
        /** Actif dans l'organisation, et toujours au catalogue. */
        available: tool !== undefined && active.has(toolId),
        compatible: reason === null,
        reason,
        onlyWith: tool ? presentTool(tool, components).onlyWith : null,
        account: accounts.find((one) => one.tool === toolId)?.status ?? null,
      }
    }),
    connector: used
      ? { ...present(used, components), company: component?.company ?? used.providerApp, notice: component?.notice ?? null }
      : null,
    upload: uploadStateOf(source, row.connectorId, uploads, component),
  }
}

export async function createAssistant(
  db: Database,
  catalog: Catalog,
  organizationId: string,
  workspaceId: string,
  input: AssistantInput,
): Promise<{ status: 'ok'; id: string } | { status: AssistantRefusal }> {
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
        })
        .returning({ id: assistant.id })
      await linkCompetences(tx, organizationId, created!.id, input.competenceIds)
      if (!(await replaceTools(tx, catalog, organizationId, created!.id, input.tools ?? []))) throw new UnknownTool()
      return { status: 'ok', id: created!.id }
    }),
  )
}

/** Change ce qui est donné et rien d'autre. Les compétences données remplacent toutes les précédentes. */
export async function updateAssistant(
  db: Database,
  catalog: Catalog,
  organizationId: string,
  id: string,
  { name, description, connectorId, competenceIds, tools }: Partial<AssistantInput>,
): Promise<{ status: 'ok' | AssistantRefusal }> {
  return refusing(() =>
    db.transaction(async (tx) => {
      const updated = await tx
        .update(assistant)
        .set({
          updatedAt: new Date(),
          ...(name !== undefined && { name: cleanText(name) }),
          ...(description !== undefined && { description: cleanText(description) }),
          ...(connectorId !== undefined && { connectorId }),
        })
        .where(and(eq(assistant.organizationId, organizationId), eq(assistant.id, id)))
        .returning({ id: assistant.id })
      if (updated.length === 0) return { status: 'not_found' as const }
      if (competenceIds) {
        await tx.delete(assistantCompetence).where(eq(assistantCompetence.assistantId, id))
        await linkCompetences(tx, organizationId, id, competenceIds)
      }
      if (tools && !(await replaceTools(tx, catalog, organizationId, id, tools))) throw new UnknownTool()
      return { status: 'ok' as const }
    }),
  )
}

async function linkCompetences(tx: Pick<Database, 'insert'>, organizationId: string, assistantId: string, ids: string[]) {
  if (ids.length === 0) return
  await tx
    .insert(assistantCompetence)
    .values(ids.map((competenceId) => ({ organizationId, assistantId, competenceId })))
}

/** Annule tout l'enregistrement. */
class UnknownTool extends Error {}

/** Remplace les outils. Un outil devenu inactif peut être gardé, mais pas ajouté. */
async function replaceTools(
  tx: Pick<Database, 'select' | 'insert' | 'delete'>,
  { tools: catalog }: Catalog,
  organizationId: string,
  assistantId: string,
  tools: AssistantToolInput[],
): Promise<boolean> {
  const previous = await tx
    .delete(assistantTool)
    .where(eq(assistantTool.assistantId, assistantId))
    .returning({ tool: assistantTool.tool })
  if (tools.length === 0) return true
  const active = await activeTools(tx, organizationId)
  const kept = new Set(previous.map(({ tool }) => tool))
  if (!tools.every(({ tool }) => kept.has(tool) || (catalog.has(tool) && active.has(tool)))) return false
  await tx.insert(assistantTool).values(tools.map(({ tool, mode }) => ({ organizationId, assistantId, tool, mode })))
  return true
}

export async function deleteAssistant(db: Database, organizationId: string, id: string) {
  const deleted = await db
    .delete(assistant)
    .where(and(eq(assistant.organizationId, organizationId), eq(assistant.id, id)))
    .returning({ id: assistant.id })
  return { status: deleted.length > 0 ? ('ok' as const) : ('not_found' as const) }
}

/** Traduit les refus de la base. Un lien vers une autre organisation est « introuvable ». */
async function refusing<T>(change: () => Promise<T>): Promise<T | { status: 'name_taken' | 'not_found' | 'unknown_competence' | 'unknown_tool' }> {
  try {
    return await change()
  } catch (error) {
    if (error instanceof UnknownTool) return { status: 'unknown_tool' }
    const constraint = constraintOf(error)
    if (constraint === 'assistant_name_unique') return { status: 'name_taken' }
    if (constraint === 'assistant_connector_fk') return { status: 'not_found' }
    if (constraint === 'assistant_competence_competence_fk') return { status: 'unknown_competence' }
    throw error
  }
}
