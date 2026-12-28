import { and, asc, count, eq, sql } from 'drizzle-orm'
import { cleanText } from './context.ts'
import { constraintOf, type Database } from './database.ts'
import { assistant, assistantCompetence, competence, organization, workspace } from './schema.ts'
import { composeCompetence, type CompetenceTexts } from './skill.ts'

export const MAX_PER_ORGANIZATION = 500

/** Les six textes, dans l'ordre où l'IA les lit. */
export const COMPETENCE_FIELDS = [
  'name',
  'description',
  'activity',
  'audience',
  'checks',
  'limits',
] as const satisfies (keyof CompetenceTexts)[]

export type Competence = typeof competence.$inferSelect
export type CompetenceRefusal = 'not_found' | 'name_taken' | 'missing_answer' | 'too_many_competences'

/** Une compétence issue d'une ancienne mission reste à compléter. */
export const isComplete = (texts: CompetenceTexts) => COMPETENCE_FIELDS.every((field) => texts[field] !== '')

const byName = asc(sql`lower(${competence.name})`)

export async function listCompetences(db: Database, organizationId: string) {
  const rows = await db
    .select({ competence, assistants: count(assistantCompetence.assistantId) })
    .from(competence)
    .leftJoin(assistantCompetence, eq(assistantCompetence.competenceId, competence.id))
    .where(eq(competence.organizationId, organizationId))
    .groupBy(competence.id)
    .orderBy(byName)
  return rows.map(({ competence: row, assistants }) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    complete: isComplete(row),
    assistants,
  }))
}

export async function findCompetence(db: Database, organizationId: string, id: string): Promise<Competence | undefined> {
  const [found] = await db
    .select()
    .from(competence)
    .where(and(eq(competence.organizationId, organizationId), eq(competence.id, id)))
  return found
}

/** Tout ce qu'affiche la page d'une compétence, avec les assistants qui l'utilisent. */
export async function readCompetence(db: Database, organizationId: string, id: string) {
  const row = await findCompetence(db, organizationId, id)
  if (!row) return undefined
  const assistants = await db
    .select({ id: assistant.id, name: assistant.name, workspace: { id: workspace.id, name: workspace.name } })
    .from(assistantCompetence)
    .innerJoin(assistant, eq(assistant.id, assistantCompetence.assistantId))
    .innerJoin(workspace, eq(workspace.id, assistant.workspaceId))
    .where(eq(assistantCompetence.competenceId, id))
    .orderBy(asc(sql`lower(${assistant.name})`), asc(assistant.id))
  const { name, description, activity, audience, checks, limits } = row
  return {
    id,
    ...{ name, description, activity, audience, checks, limits },
    complete: isComplete(row),
    text: composeCompetence(row),
    assistants,
  }
}

export const cleanTexts = <T extends Partial<CompetenceTexts>>(texts: T) =>
  Object.fromEntries(
    COMPETENCE_FIELDS.flatMap((field) => (texts[field] === undefined ? [] : [[field, cleanText(texts[field])]])),
  ) as T

export async function createCompetence(
  db: Database,
  organizationId: string,
  input: CompetenceTexts,
): Promise<{ status: 'ok'; id: string } | { status: CompetenceRefusal }> {
  const texts = cleanTexts(input)
  if (!isComplete(texts)) return { status: 'missing_answer' }
  return refusing(() =>
    db.transaction(async (tx) => {
      // Un seul ajout à la fois dans une organisation, pour compter sans erreur.
      await tx
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.id, organizationId))
        .for('update')
      if ((await tx.$count(competence, eq(competence.organizationId, organizationId))) >= MAX_PER_ORGANIZATION) {
        return { status: 'too_many_competences' }
      }
      const [created] = await tx
        .insert(competence)
        .values({ organizationId, ...texts })
        .returning({ id: competence.id })
      return { status: 'ok', id: created!.id }
    }),
  )
}

/** Change ce qui est donné et rien d'autre, si la compétence est alors complète. */
export async function updateCompetence(
  db: Database,
  organizationId: string,
  id: string,
  change: Partial<CompetenceTexts>,
): Promise<{ status: 'ok' | CompetenceRefusal }> {
  const texts = cleanTexts(change)
  const here = and(eq(competence.organizationId, organizationId), eq(competence.id, id))
  return refusing(() =>
    db.transaction(async (tx) => {
      const [current] = await tx.select().from(competence).where(here).for('update')
      if (!current) return { status: 'not_found' }
      if (!isComplete({ ...current, ...texts })) return { status: 'missing_answer' }
      await tx.update(competence).set(texts).where(here)
      return { status: 'ok' }
    }),
  )
}

export async function deleteCompetence(db: Database, organizationId: string, id: string) {
  const deleted = await db
    .delete(competence)
    .where(and(eq(competence.organizationId, organizationId), eq(competence.id, id)))
    .returning({ id: competence.id })
  return { status: deleted.length > 0 ? ('ok' as const) : ('not_found' as const) }
}

async function refusing<T>(change: () => Promise<T>): Promise<T | { status: 'name_taken' }> {
  try {
    return await change()
  } catch (error) {
    if (constraintOf(error) === 'competence_name_unique') return { status: 'name_taken' }
    throw error
  }
}
