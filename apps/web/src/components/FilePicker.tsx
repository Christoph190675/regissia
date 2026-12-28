import { useEffect, useRef, useState } from 'react'
import { explainFolder, readContent, type Content, type Directory } from '../folders/local.ts'

/** Fichier coché. `path` : son emplacement depuis le dossier de l'espace, affiché mais jamais envoyé. */
export type PickedFile = { path: string; handle: FileSystemFileHandle }

type FilePickerProps = { directory: Directory; picked: PickedFile[]; onChange: (picked: PickedFile[]) => void }

/** Fichiers du dossier de l'espace à cocher. Rien n'est lu ni envoyé avant le lancement. */
export function FilePicker({ directory, picked, onChange }: FilePickerProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Fermer le dossier' : `Choisir dans le dossier « ${directory.name} »`}
      </button>
      {open && <Explorer root={directory} picked={picked} onChange={onChange} />}
    </>
  )
}

type PickedFilesProps = { picked: PickedFile[]; onChange: (picked: PickedFile[]) => void }

/** Fichiers cochés, toujours visibles, même si le dossier ne l'est plus. */
export function PickedFiles({ picked, onChange }: PickedFilesProps) {
  const list = useRef<HTMLUListElement>(null)
  if (picked.length === 0) return null

  function remove(path: string) {
    onChange(picked.filter((file) => file.path !== path))
    // Le bouton disparaît : le clavier passe au suivant, ou revient au dossier.
    const area = list.current?.parentElement
    requestAnimationFrame(() => area?.querySelector<HTMLElement>('.files button, button')?.focus())
  }

  return (
    <ul ref={list} className="files" aria-label="Fichiers choisis dans le dossier">
      {picked.map(({ path }) => (
        <li key={path}>
          {path}{' '}
          <button type="button" className="link-button" aria-label={`Retirer ${path}`} onClick={() => remove(path)}>
            Retirer
          </button>
        </li>
      ))}
    </ul>
  )
}

type ExplorerProps = { root: Directory; picked: PickedFile[]; onChange: (picked: PickedFile[]) => void }

function Explorer({ root, picked, onChange }: ExplorerProps) {
  const [trail, setTrail] = useState<Directory[]>([])
  const [content, setContent] = useState<Content & { of: Directory }>()
  const [problem, setProblem] = useState<string>()
  const title = useRef<HTMLLegendElement>(null)
  const shown = trail.at(-1) ?? root

  useEffect(() => {
    let left = false
    readContent(shown).then(
      (found) => !left && setContent({ ...found, of: shown }),
      (error: unknown) => !left && setProblem(explainFolder(error)),
    )
    return () => {
      left = true
    }
  }, [shown])

  /** Le bouton utilisé disparaît avec la liste : le clavier reprend au nom du dossier ouvert. */
  function go(next: Directory[]) {
    setProblem(undefined)
    setTrail(next)
    title.current?.focus()
  }

  function toggle(path: string, handle: FileSystemFileHandle, checked: boolean) {
    const others = picked.filter((file) => file.path !== path)
    onChange(checked ? [...others, { path, handle }] : others)
  }

  const pathOf = (name: string) => [...trail.map((folder) => folder.name), name].join(' / ')
  const ready = !problem && content?.of === shown ? content : undefined
  return (
    <fieldset className="folder-tree">
      <legend ref={title} tabIndex={-1}>
        {[root, ...trail].map(({ name }) => name).join(' / ')}
      </legend>
      {trail.length > 0 && (
        <button type="button" className="link-button" onClick={() => go(trail.slice(0, -1))}>
          ← Dossier parent
        </button>
      )}
      <div role="status">
        {problem}
        {!problem && !ready && 'Lecture du dossier…'}
        {ready && ready.folders.length + ready.files.length === 0 && 'Ce dossier est vide.'}
      </div>
      {ready && ready.folders.length + ready.files.length > 0 && (
        <ul>
          {ready.folders.map((folder) => (
            <li key={folder.name}>
              <button
                type="button"
                className="folder-open"
                aria-label={`Ouvrir le dossier ${folder.name}`}
                onClick={() => go([...trail, folder])}
              >
                {folder.name} ▸
              </button>
            </li>
          ))}
          {ready.files.map((handle) => {
            const path = pathOf(handle.name)
            return (
              <li key={handle.name}>
                <label className="claim">
                  <input
                    type="checkbox"
                    checked={picked.some((file) => file.path === path)}
                    onChange={(event) => toggle(path, handle, event.target.checked)}
                  />
                  <span>{handle.name}</span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </fieldset>
  )
}
