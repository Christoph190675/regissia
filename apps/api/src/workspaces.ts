import { and, count, eq, inArray } from 'drizzle-orm'
import { cleanAnswers, cleanText, compose, inheritedFrom, type Answers } from './context.ts'
import type { Database } from './database.ts'
import { assistant, organization, workspace } from './schema.ts'

/** Niveaux de dossiers, racine comprise. */
export const MAX_DEPTH = 10
/** L'arborescence est lue et affichée en entier : elle doit rester d'une taille raisonnable. */
export const MAX_WORKSPACES = 1_000

export type WorkspaceResult =
  | 'ok'
  | 'not_found'
  | 'name_taken'
  | 'too_deep'
  | 'too_many_workspaces'
  | 'invalid_move'
  | 'not_empty'
  | 'missing_answer'

export type Appearance = { description: string; icon: string; color: string }
/** `instructions` : texte corrigé à la main, ou rien pour garder le texte composé. */
export type ContextInput = { answers: Answers; instructions: string | null }

/** Dossiers de l'ordinateur à reprendre comme sous-espaces, avec ce qu'ils contiennent. */
export type FolderInput = { name: string; children: FolderInput[] }
/** Espaces correspondants, dans le même ordre. */
export type ImportedFolder = { id: string; children: ImportedFolder[] }

type Node = Awaited<ReturnType<typeof listWorkspaces>>[number]
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

export async function listWorkspaces(db: Pick<Database, 'select'>, organizationId: string) {
  return db
    .select({
      id: workspace.id,
      parentId: workspace.parentId,
      name: workspace.name,
      description: workspace.description,
      icon: workspace.icon,
      color: workspace.color,
      /** Nombre d'assistants, sans ceux des sous-espaces : la suppression l'annonce. */
      assistants: count(assistant.id),
    })
    .from(workspace)
    .leftJoin(assistant, eq(assistant.workspaceId, workspace.id))
    .where(eq(workspace.organizationId, organizationId))
    .groupBy(workspace.id)
}

/** Contexte que recevront les assistants de cet espace, et d'où viennent ses réponses. */
export async function readContext(db: Database, organizationId: string, id: string) {
  const tree = await listWorkspaces(db, organizationId)
  if (!tree.some((node) => node.id === id)) return undefined
  const path = await contextsOf(db, organizationId, ancestorsOf(tree, id))
  const space = path.at(-1)
  // Supprimé entre les deux lectures.
  if (space?.id !== id) return undefined
  const inherited = inheritedFrom(path.slice(0, -1))
  const { text, complete } = compose(inherited, space.answers)
  return {
    answers: space.answers,
    inherited,
    instructions: space.instructions ?? text,
    correctedFrom: space.instructionsBase,
    outdated: space.instructions !== null && space.instructionsBase !== text,
    complete,
  }
}

/** Texte composé pour ces réponses dans cet espace parent. N'enregistre rien. */
export async function previewInstructions(
  db: Database,
  organizationId: string,
  parentId: string | null,
  answers: Answers,
): Promise<{ status: 'ok'; instructions: string } | { status: 'not_found' | 'missing_answer' }> {
  const tree = parentId ? await listWorkspaces(db, organizationId) : []
  if (parentId && !tree.some(({ id }) => id === parentId)) return { status: 'not_found' }
  const composed = await composeIn(db, organizationId, tree, parentId, answers)
  return composed.complete ? { status: 'ok', instructions: composed.text } : { status: 'missing_answer' }
}

export async function createWorkspace(
  db: Database,
  organizationId: string,
  input: { name: string; parentId: string | null; context: ContextInput } & Partial<Appearance>,
): Promise<WorkspaceResult> {
  return changeTree(db, organizationId, async (tx, tree) => {
    if (input.parentId && !tree.some(({ id }) => id === input.parentId)) return 'not_found'
    if (tree.length >= MAX_WORKSPACES) return 'too_many_workspaces'
    if (depthOf(tree, input.parentId) + 1 > MAX_DEPTH) return 'too_deep'
    const context = await contextColumns(tx, organizationId, tree, input.parentId, input.context)
    if (!context) return 'missing_answer'
    await tx.insert(workspace).values({
      organizationId,
      parentId: input.parentId,
      name: cleanName(input.name),
      ...appearanceColumns(input),
      ...context,
    })
    return 'ok'
  })
}

/**
 * Crée un sous-espace par dossier, tous ou aucun. Un sous-espace du même nom est repris tel quel.
 * Les nouveaux ont l'apparence de l'espace d'arrivée, et héritent de son contexte.
 */
export async function importFolders(
  db: Database,
  organizationId: string,
  id: string,
  folders: FolderInput[],
): Promise<{ status: 'ok'; folders: ImportedFolder[] } | { status: Exclude<WorkspaceResult, 'ok'> }> {
  let imported: ImportedFolder[] = []
  const status = await changeTree(db, organizationId, async (tx, tree) => {
    const target = tree.find((node) => node.id === id)
    if (!target) return 'not_found'
    const depth = depthOf(tree, id)
    if (folders.some((folder) => depth + levelsOf(folder) > MAX_DEPTH)) return 'too_deep'
    if (folders.some(hasTwins) || hasTwins({ name: '', children: folders })) return 'name_taken'
    const noAnswers = { identity: '', audience: '', priority: '' }
    if (!(await composeIn(tx, organizationId, tree, id, noAnswers)).complete) return 'missing_answer'

    let total = tree.length
    async function add(parentId: string, children: FolderInput[]): Promise<ImportedFolder[]> {
      const added: ImportedFolder[] = []
      for (const folder of children) {
        const known = tree.find((node) => node.parentId === parentId && sameName(node.name, folder.name))
        const spaceId = known?.id ?? (await create(parentId, folder.name))
        added.push({ id: spaceId, children: await add(spaceId, folder.children) })
      }
      return added
    }
    async function create(parentId: string, name: string) {
      if (++total > MAX_WORKSPACES) throw new TooMany()
      const { icon, color } = target!
      const [row] = await tx
        .insert(workspace)
        .values({ organizationId, parentId, name: cleanName(name), icon, color })
        .returning({ id: workspace.id })
      return row!.id
    }
    imported = await add(id, folders)
    return 'ok'
  }).catch((error: unknown) => {
    // Une erreur annule aussi les espaces déjà créés.
    if (error instanceof TooMany) return 'too_many_workspaces' as const
    throw error
  })
  return status === 'ok' ? { status, folders: imported } : { status }
}

class TooMany extends Error {}

const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase()

const levelsOf = (folder: FolderInput): number => 1 + Math.max(0, ...folder.children.map(levelsOf))

/** Deux dossiers voisins du même nom, à un niveau quelconque : ils donneraient le même espace. */
const hasTwins = ({ children }: FolderInput): boolean =>
  new Set(children.map(({ name }) => cleanName(name).toLowerCase())).size < children.length || children.some(hasTwins)

/**
 * Change ce qui est donné et rien d'autre. Un dossier se déplace avec tout ce qu'il contient,
 * et `parentId: null` le met à la racine.
 */
export async function updateWorkspace(
  db: Database,
  organizationId: string,
  id: string,
  change: { name?: string; parentId?: string | null; context?: ContextInput } & Partial<Appearance>,
): Promise<WorkspaceResult> {
  return changeTree(db, organizationId, async (tx, tree) => {
    const current = tree.find((node) => node.id === id)
    if (!current) return 'not_found'
    const { parentId } = change
    if (parentId !== undefined) {
      if (parentId && !tree.some((node) => node.id === parentId)) return 'not_found'
      if (ancestorsOf(tree, parentId).includes(id)) return 'invalid_move'
      if (depthOf(tree, parentId) + heightOf(tree, id) > MAX_DEPTH) return 'too_deep'
    }
    const parent = parentId === undefined ? current.parentId : parentId
    const context = change.context && (await contextColumns(tx, organizationId, tree, parent, change.context))
    if (change.context && !context) return 'missing_answer'
    await tx
      .update(workspace)
      .set({
        ...appearanceColumns(change),
        ...context,
        ...(change.name !== undefined && { name: cleanName(change.name) }),
        ...(parentId !== undefined && { parentId }),
      })
      .where(and(eq(workspace.organizationId, organizationId), eq(workspace.id, id)))
    return 'ok'
  })
}

/** Supprime un dossier. S'il contient des dossiers ou des assistants, il faut le demander explicitement. */
export async function deleteWorkspace(
  db: Database,
  organizationId: string,
  id: string,
  withChildren: boolean,
): Promise<WorkspaceResult> {
  return changeTree(db, organizationId, async (tx, tree) => {
    const current = tree.find((node) => node.id === id)
    if (!current) return 'not_found'
    const empty = current.assistants === 0 && !tree.some((node) => node.parentId === id)
    if (!withChildren && !empty) return 'not_empty'
    await tx.delete(workspace).where(and(eq(workspace.organizationId, organizationId), eq(workspace.id, id)))
    return 'ok'
  })
}

/**
 * Un seul changement à la fois par organisation : deux déplacements simultanés
 * pourraient sinon placer deux dossiers l'un dans l'autre.
 */
async function changeTree(
  db: Database,
  organizationId: string,
  change: (tx: Transaction, tree: Node[]) => Promise<WorkspaceResult>,
): Promise<WorkspaceResult> {
  try {
    return await db.transaction(async (tx) => {
      const locked = await tx
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.id, organizationId))
        .for('update')
      if (locked.length === 0) return 'not_found'
      return change(tx, await listWorkspaces(tx, organizationId))
    })
  } catch (error) {
    const cause = error instanceof Error ? (error.cause as { constraint?: string } | undefined) : undefined
    if (cause?.constraint === 'workspace_sibling_name_unique') return 'name_taken'
    throw error
  }
}

const appearanceColumns = ({ description, icon, color }: Partial<Appearance>) => ({
  ...(description !== undefined && { description: cleanName(description) }),
  ...(icon !== undefined && { icon }),
  ...(color !== undefined && { color }),
})

/** Réponses et textes de ces espaces, dans l'ordre demandé. */
async function contextsOf(db: Pick<Database, 'select'>, organizationId: string, ids: string[]) {
  if (ids.length === 0) return []
  const rows = await db
    .select({
      id: workspace.id,
      name: workspace.name,
      answers: {
        identity: workspace.answerIdentity,
        audience: workspace.answerAudience,
        priority: workspace.answerPriority,
      },
      instructions: workspace.instructions,
      instructionsBase: workspace.instructionsBase,
    })
    .from(workspace)
    .where(and(eq(workspace.organizationId, organizationId), inArray(workspace.id, ids)))
  return rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
}

async function composeIn(
  db: Pick<Database, 'select'>,
  organizationId: string,
  tree: Node[],
  parentId: string | null,
  answers: Answers,
) {
  const parents = await contextsOf(db, organizationId, ancestorsOf(tree, parentId))
  return compose(inheritedFrom(parents), cleanAnswers(answers))
}

/** Contexte à enregistrer, ou rien si une question reste sans réponse. */
async function contextColumns(
  tx: Transaction,
  organizationId: string,
  tree: Node[],
  parentId: string | null,
  input: ContextInput,
) {
  const { text, complete } = await composeIn(tx, organizationId, tree, parentId, input.answers)
  if (!complete) return undefined
  const answers = cleanAnswers(input.answers)
  const written = input.instructions === null ? text : cleanText(input.instructions)
  const corrected = written !== text
  return {
    answerIdentity: answers.identity,
    answerAudience: answers.audience,
    answerPriority: answers.priority,
    instructions: corrected ? written : null,
    instructionsBase: corrected ? text : null,
  }
}

/** « é » peut s'écrire de deux façons en Unicode : une seule est gardée, pour comparer les noms. */
const cleanName = (name: string) => name.trim().normalize('NFC')

/** Le chemin de la racine jusqu'au dossier donné, compris. */
function ancestorsOf(tree: Node[], id: string | null): string[] {
  const parents = new Map(tree.map((node) => [node.id, node.parentId]))
  const path: string[] = []
  for (let current = id; current; current = parents.get(current) ?? null) path.unshift(current)
  return path
}

const depthOf = (tree: Node[], id: string | null) => ancestorsOf(tree, id).length

/** Nombre de niveaux occupés par un dossier et ce qu'il contient. */
function heightOf(tree: Node[], id: string): number {
  let height = 0
  for (let level = [id]; level.length > 0; height++) {
    const parents = new Set(level)
    level = tree.filter(({ parentId }) => parentId && parents.has(parentId)).map((node) => node.id)
  }
  return height
}
