/**
 * Association d'un espace à un dossier de l'ordinateur. Elle reste dans ce navigateur :
 * le serveur ne connaît ni le dossier, ni son nom.
 */
export type Link = {
  /** Compte qui a fait l'association : les autres comptes du navigateur ne la voient pas. */
  userId: string
  organizationId: string
  workspaceId: string
  name: string
  /** Accès donné par la personne. Seulement pour un espace de premier niveau. */
  handle?: FileSystemDirectoryHandle
}

const TABLE = 'folder'

let opening: Promise<IDBDatabase> | undefined
const open = () =>
  (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('regissia', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE, { keyPath: ['userId', 'workspaceId'] })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    opening = undefined
    throw error
  }))

async function run<T>(mode: IDBTransactionMode, act: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const transaction = (await open()).transaction(TABLE, mode)
  const request = act(transaction.objectStore(TABLE))
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

export const readLink = (userId: string, workspaceId: string) =>
  run<Link | undefined>('readonly', (table) => table.get([userId, workspaceId]))

export const saveLink = (link: Link) => run('readwrite', (table) => table.put(link))

/** Oublie ces espaces. Le dossier et ses fichiers ne changent pas. */
export async function forgetLinks(userId: string, workspaceIds: string[]) {
  for (const id of workspaceIds) await run('readwrite', (table) => table.delete([userId, id]))
}

/** Oublie les espaces de cette organisation qui n'existent plus. */
export async function forgetDeleted(userId: string, organizationId: string, workspaceIds: string[]) {
  const links = await run<Link[]>('readonly', (table) => table.getAll())
  const known = new Set(workspaceIds)
  const gone = links.filter(
    (link) => link.userId === userId && link.organizationId === organizationId && !known.has(link.workspaceId),
  )
  await forgetLinks(userId, gone.map(({ workspaceId }) => workspaceId))
}
