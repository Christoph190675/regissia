import { useCallback, useEffect, useRef, useState } from 'react'
import { useOrganization, useUser } from '../session.tsx'
import type { Space } from '../tree.ts'
import { askPermission, findFolder, type Directory, type FolderState } from './local.ts'
import { forgetLinks, saveLink } from './storage.ts'

export type Folder = ReturnType<typeof useFolder>

/** Dossier de l'ordinateur associé à un espace. `path` : de l'espace de premier niveau à celui affiché. */
export function useFolder(path: Space[]) {
  const userId = useUser().id
  const organizationId = useOrganization().id
  const key = path.map(({ id }) => id).join(' ')
  const [found, setFound] = useState<{ key: string; state: FolderState }>()
  const latest = useRef(0)
  // Toujours le chemin le plus récent, sans relire le dossier à chaque affichage.
  const current = useRef(path)
  current.current = path

  const refresh = useCallback(async (): Promise<FolderState> => {
    const turn = ++latest.current
    const state = await findFolder(userId, organizationId, current.current).catch(
      // Stockage du navigateur fermé, en navigation privée par exemple.
      (): FolderState => ({ status: 'unsupported' }),
    )
    if (turn === latest.current) setFound({ key, state })
    return state
  }, [userId, organizationId, key])

  useEffect(() => {
    void refresh()
    return () => void latest.current++
  }, [refresh])

  const state: FolderState = found?.key === key ? found.state : { status: 'loading' }

  /** Associe un dossier à l'espace de premier niveau. Ses sous-espaces seront cherchés dedans. */
  async function link(handle: Directory) {
    const top = path[0]!
    await forgetLinks(userId, idsIn(top))
    await saveLink({ userId, organizationId, workspaceId: top.id, name: handle.name, handle })
    return refresh()
  }

  async function unlink() {
    await forgetLinks(userId, idsIn(path[0]!))
    return refresh()
  }

  /** Retient le sous-dossier d'un sous-espace. */
  async function linkChild(workspaceId: string, name: string) {
    await saveLink({ userId, organizationId, workspaceId, name })
  }

  /** Oublie un espace déplacé et ce qu'il contient : ses sous-dossiers se cherchent à sa nouvelle place. */
  const forget = (space: Space) => forgetLinks(userId, idsIn(space))

  /** Dossier prêt à servir, après avoir redemandé l'accord si besoin. À appeler pendant un clic. */
  async function open(): Promise<FolderState> {
    if (state.status === 'locked' && !(await askPermission(state.root).catch(() => false))) return state
    return refresh()
  }

  return { state, refresh, link, unlink, linkChild, forget, open }
}

const idsIn = (space: Space): string[] => [space.id, ...space.children.flatMap(idsIn)]
