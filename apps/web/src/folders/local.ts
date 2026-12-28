import type { Space } from '../tree.ts'
import { numbered, safeName, sameName } from './names.ts'
import { readLink, saveLink } from './storage.ts'

export type Directory = FileSystemDirectoryHandle

// Absents des types de TypeScript : seuls Chrome, Edge et les navigateurs proches les proposent.
type Permission = { mode: 'readwrite' }
type WithPermission = {
  queryPermission(wanted: Permission): Promise<PermissionState>
  requestPermission(wanted: Permission): Promise<PermissionState>
}
type Picker = { showDirectoryPicker?: (options: Permission & { id: string }) => Promise<Directory> }

const wanted: Permission = { mode: 'readwrite' }
const withPermission = (handle: Directory) => handle as Directory & WithPermission

export const canUseFolders = () => 'showDirectoryPicker' in window && 'indexedDB' in window

/** Dossier choisi, ou rien si la personne renonce. À appeler pendant un clic. */
export async function pickDirectory(): Promise<Directory | undefined> {
  try {
    return await (window as Picker).showDirectoryPicker!({ ...wanted, id: 'regissia' })
  } catch (error) {
    if (nameOf(error) === 'AbortError') return undefined
    throw error
  }
}

/** Redemande l'accord si besoin. À appeler pendant un clic. */
export const askPermission = async (handle: Directory) =>
  (await withPermission(handle).requestPermission(wanted)) === 'granted'

export type FolderState =
  /** `unsupported` : le navigateur ne le permet pas. `none` : aucun dossier associé. */
  | { status: 'loading' | 'unsupported' | 'none' }
  | { status: 'ready'; name: string; directory: Directory; path: string[] }
  /** L'accord est à redonner. */
  | { status: 'locked'; name: string; root: Directory }
  /** Le dossier de l'espace de premier niveau n'est plus là. */
  | { status: 'missing'; name: string }
  /** `space`, l'espace affiché ou un de ses parents, n'a pas de sous-dossier dans `parent`. */
  | { status: 'unlinked'; space: Space; parent: Directory }

/** Dossier d'un espace, cherché depuis celui de l'espace de premier niveau. `path` : de la racine à l'espace. */
export async function findFolder(userId: string, organizationId: string, path: Space[]): Promise<FolderState> {
  if (!canUseFolders()) return { status: 'unsupported' }
  const [top, ...below] = path
  const link = top && (await readLink(userId, top.id))
  if (!link?.handle) return { status: 'none' }
  const root = link.handle
  if ((await withPermission(root).queryPermission(wanted)) !== 'granted') return { status: 'locked', name: root.name, root }
  if (!(await exists(root))) return { status: 'missing', name: root.name }

  let directory = root
  const names = [root.name]
  for (const space of below) {
    const known = await readLink(userId, space.id)
    const found = await childOf(directory, known?.name ?? safeName(space.name))
    if (!found) return { status: 'unlinked', space, parent: directory }
    // Retenu dès maintenant : l'espace pourra être renommé, pas son dossier.
    if (!known) await saveLink({ userId, organizationId, workspaceId: space.id, name: found.name })
    directory = found
    names.push(found.name)
  }
  return { status: 'ready', name: directory.name, directory, path: names }
}

async function exists(directory: Directory) {
  try {
    await directory.keys().next()
    return true
  } catch (error) {
    if (nameOf(error) === 'NotFoundError') return false
    throw error
  }
}

async function childOf(directory: Directory, name: string): Promise<Directory | undefined> {
  try {
    return await directory.getDirectoryHandle(name)
  } catch (error) {
    if (isAbsent(error)) return undefined
    throw error
  }
}

export type Content = { folders: Directory[]; files: FileSystemFileHandle[] }

/** Contenu d'un dossier, sans celui de ses sous-dossiers, par ordre alphabétique. */
export async function readContent(directory: Directory): Promise<Content> {
  const content: Content = { folders: [], files: [] }
  for await (const entry of directory.values()) {
    if (entry.kind === 'directory') content.folders.push(entry)
    else content.files.push(entry)
  }
  const { compare } = new Intl.Collator('fr', { numeric: true })
  const byName = (a: FileSystemHandle, b: FileSystemHandle) => compare(a.name, b.name)
  content.folders.sort(byName)
  content.files.sort(byName)
  return content
}

/** Sous-dossier de ce nom, créé s'il n'existe pas. */
export const ensureDirectory = (parent: Directory, name: string) =>
  parent.getDirectoryHandle(safeName(name), { create: true })

/** Copie du fichier dans sa version du moment, ou rien s'il n'est plus là. */
export async function readFile(handle: FileSystemFileHandle): Promise<File | undefined> {
  try {
    const file = await handle.getFile()
    return new File([await file.arrayBuffer()], file.name, { type: file.type })
  } catch (error) {
    // « NotReadableError » : changé ou supprimé pendant la lecture.
    if (isAbsent(error) || nameOf(error) === 'NotReadableError') return undefined
    throw error
  }
}

/** Fichiers écrits avant un échec, et celui qui a échoué. */
export class StoreError extends Error {
  readonly saved: string[]
  readonly failed: string
  constructor(saved: string[], failed: string, cause: unknown) {
    super('rangement interrompu', { cause })
    this.saved = saved
    this.failed = failed
  }
}

/** Écrit chaque fichier sous un nom libre et renvoie ces noms. Aucun fichier existant n'est touché. */
export async function storeFiles(directory: Directory, files: { name: string; content: Blob }[]): Promise<string[]> {
  const taken = (await readContent(directory).then(({ folders, files }) => [...folders, ...files])).map(({ name }) => name)
  const saved: string[] = []
  for (const { name, content } of files) {
    const wantedName = safeName(name)
    let free = wantedName
    for (let count = 2; taken.some((other) => sameName(other, free)); count++) free = numbered(wantedName, count)
    try {
      const handle = await directory.getFileHandle(free, { create: true })
      const writable = await handle.createWritable()
      try {
        await writable.write(content)
        await writable.close()
      } catch (error) {
        await writable.abort().catch(() => {})
        throw error
      }
    } catch (error) {
      throw new StoreError(saved, free, error)
    }
    taken.push(free)
    saved.push(free)
  }
  return saved
}

const nameOf = (error: unknown) => (error instanceof Error || error instanceof DOMException ? error.name : '')
/** Rien à ce nom, ou un fichier à la place d'un dossier. */
const isAbsent = (error: unknown) => ['NotFoundError', 'TypeMismatchError'].includes(nameOf(error))

/** Raison d'un échec, en mots simples. */
export function explainFolder(error: unknown): string {
  switch (nameOf(error instanceof StoreError ? error.cause : error)) {
    case 'NotFoundError':
      return 'Le dossier n’est plus à sa place.'
    case 'NotAllowedError':
      return 'Le navigateur n’a plus l’accord d’utiliser ce dossier.'
    case 'SecurityError':
      return 'Le navigateur refuse ce dossier ou ce fichier.'
    case 'QuotaExceededError':
      return 'Il n’y a plus assez de place sur le disque.'
    case 'NoModificationAllowedError':
      return 'Un fichier est ouvert dans un autre logiciel, ou protégé.'
    default:
      return 'Le dossier n’a pas pu être utilisé.'
  }
}
