import { and, eq } from 'drizzle-orm'
import type { Database } from './database.ts'
import { organization, workspace } from './schema.ts'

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

type Node = { id: string; parentId: string | null }
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

export async function listWorkspaces(db: Pick<Database, 'select'>, organizationId: string) {
  return db
    .select({ id: workspace.id, parentId: workspace.parentId, name: workspace.name })
    .from(workspace)
    .where(eq(workspace.organizationId, organizationId))
}

export async function createWorkspace(
  db: Database,
  organizationId: string,
  input: { name: string; parentId: string | null },
): Promise<WorkspaceResult> {
  return changeTree(db, organizationId, async (tx, tree) => {
    if (input.parentId && !tree.some(({ id }) => id === input.parentId)) return 'not_found'
    if (tree.length >= MAX_WORKSPACES) return 'too_many_workspaces'
    if (depthOf(tree, input.parentId) + 1 > MAX_DEPTH) return 'too_deep'
    await tx.insert(workspace).values({ organizationId, parentId: input.parentId, name: cleanName(input.name) })
    return 'ok'
  })
}

/** Renomme ou déplace un dossier, avec tout ce qu'il contient. `parentId: null` le met à la racine. */
export async function updateWorkspace(
  db: Database,
  organizationId: string,
  id: string,
  change: { name?: string; parentId?: string | null },
): Promise<WorkspaceResult> {
  return changeTree(db, organizationId, async (tx, tree) => {
    if (!tree.some((node) => node.id === id)) return 'not_found'
    const { parentId } = change
    if (parentId !== undefined) {
      if (parentId && !tree.some((node) => node.id === parentId)) return 'not_found'
      if (ancestorsOf(tree, parentId).includes(id)) return 'invalid_move'
      if (depthOf(tree, parentId) + heightOf(tree, id) > MAX_DEPTH) return 'too_deep'
    }
    await tx
      .update(workspace)
      .set({
        ...(change.name !== undefined && { name: cleanName(change.name) }),
        ...(parentId !== undefined && { parentId }),
      })
      .where(and(eq(workspace.organizationId, organizationId), eq(workspace.id, id)))
    return 'ok'
  })
}

/** Supprime un dossier. S'il en contient d'autres, il faut le demander explicitement. */
export async function deleteWorkspace(
  db: Database,
  organizationId: string,
  id: string,
  withChildren: boolean,
): Promise<WorkspaceResult> {
  return changeTree(db, organizationId, async (tx, tree) => {
    if (!tree.some((node) => node.id === id)) return 'not_found'
    if (!withChildren && tree.some((node) => node.parentId === id)) return 'not_empty'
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

/** « é » peut s'écrire de deux façons en Unicode : une seule est gardée, pour comparer les noms. */
const cleanName = (name: string) => name.trim().normalize('NFC')

/** Le dossier donné, puis ses parents jusqu'à la racine. */
function ancestorsOf(tree: Node[], id: string | null): string[] {
  const parents = new Map(tree.map((node) => [node.id, node.parentId]))
  const path: string[] = []
  for (let current = id; current; current = parents.get(current) ?? null) path.push(current)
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
