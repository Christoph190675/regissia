export type Workspace = { id: string; parentId: string | null; name: string }
export type Folder = Workspace & { children: Folder[] }

/** Range les dossiers les uns dans les autres, par ordre alphabétique (« 2 » avant « 10 »). */
export function buildTree(workspaces: Workspace[]): Folder[] {
  const folders = new Map(workspaces.map((row) => [row.id, { ...row, children: [] as Folder[] }]))
  const roots: Folder[] = []
  for (const folder of folders.values()) {
    const parent = folder.parentId ? folders.get(folder.parentId) : undefined
    ;(parent?.children ?? roots).push(folder)
  }
  const { compare } = new Intl.Collator('fr', { numeric: true })
  const sort = (list: Folder[]) => {
    list.sort((a, b) => compare(a.name, b.name))
    for (const { children } of list) sort(children)
  }
  sort(roots)
  return roots
}

export const countInside = (folder: Folder): number =>
  folder.children.reduce((total, child) => total + 1 + countInside(child), 0)

/** Endroits où un dossier peut aller, avec leur chemin complet : partout sauf en lui-même. */
export function destinations(tree: Folder[], moved: string, path = ''): { id: string; path: string }[] {
  return tree
    .filter(({ id }) => id !== moved)
    .flatMap((folder) => {
      const full = path ? `${path} / ${folder.name}` : folder.name
      return [{ id: folder.id, path: full }, ...destinations(folder.children, moved, full)]
    })
}
