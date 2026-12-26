import type { Appearance } from './appearance.tsx'

export type Workspace = { id: string; parentId: string | null; name: string; assistants: number } & Appearance
export type Space = Workspace & { children: Space[] }

/** Range les espaces les uns dans les autres, par ordre alphabétique (« 2 » avant « 10 »). */
export function buildTree(workspaces: Workspace[]): Space[] {
  const spaces = new Map(workspaces.map((row) => [row.id, { ...row, children: [] as Space[] }]))
  const roots: Space[] = []
  for (const space of spaces.values()) {
    const parent = space.parentId ? spaces.get(space.parentId) : undefined
    ;(parent?.children ?? roots).push(space)
  }
  const { compare } = new Intl.Collator('fr', { numeric: true })
  const sort = (list: Space[]) => {
    list.sort((a, b) => compare(a.name, b.name))
    for (const { children } of list) sort(children)
  }
  sort(roots)
  return roots
}

export const countInside = (space: Space): number =>
  space.children.reduce((total, child) => total + 1 + countInside(child), 0)

/** Assistants de cet espace et de ceux qu'il contient. */
export const countAssistants = (space: Space): number =>
  space.children.reduce((total, child) => total + countAssistants(child), space.assistants)

/** Endroits où un espace peut aller, avec leur chemin complet : partout sauf en lui-même. */
export function destinations(tree: Space[], moved: string, path = ''): { id: string; path: string }[] {
  return tree
    .filter(({ id }) => id !== moved)
    .flatMap((space) => {
      const full = path ? `${path} / ${space.name}` : space.name
      return [{ id: space.id, path: full }, ...destinations(space.children, moved, full)]
    })
}

/** Chemin de la racine jusqu'à cet espace compris, ou vide s'il n'existe pas. */
export function pathTo(tree: Space[], id: string | null | undefined): Space[] {
  for (const space of tree) {
    if (space.id === id) return [space]
    const below = pathTo(space.children, id)
    if (below.length > 0) return [space, ...below]
  }
  return []
}
