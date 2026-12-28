import { useEffect, useState } from 'react'
import { explainFolder, readContent, type Content, type Directory } from '../folders/local.ts'

/** Fichier coché. `path` : son emplacement depuis le dossier de l'espace. */
export type PickedFile = { path: string; handle: FileSystemFileHandle }

type FilePickerProps = { directory: Directory; picked: PickedFile[]; onChange: (picked: PickedFile[]) => void }

/** Fichiers du dossier de l'espace à cocher. Rien n'est lu ni envoyé avant le lancement. */
export function FilePicker({ directory, picked, onChange }: FilePickerProps) {
  const [open, setOpen] = useState(false)
  return (
    <div className="file-picker">
      <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Fermer le dossier' : `Choisir dans le dossier « ${directory.name} »`}
      </button>
      {open && <Explorer root={directory} picked={picked} onChange={onChange} />}
      {picked.length > 0 && (
        <ul className="files" aria-label="Fichiers choisis dans le dossier">
          {picked.map(({ path }) => (
            <li key={path}>
              {path}{' '}
              <button
                type="button"
                className="link-button"
                aria-label={`Retirer ${path}`}
                onClick={() => onChange(picked.filter((other) => other.path !== path))}
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

type ExplorerProps = { root: Directory; picked: PickedFile[]; onChange: (picked: PickedFile[]) => void }

function Explorer({ root, picked, onChange }: ExplorerProps) {
  const [trail, setTrail] = useState<Directory[]>([])
  const [content, setContent] = useState<Content & { of: Directory }>()
  const [problem, setProblem] = useState<string>()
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

  function go(next: Directory[]) {
    setProblem(undefined)
    setTrail(next)
  }

  const pathOf = (name: string) => [...trail.map((folder) => folder.name), name].join(' / ')
  const ready = content?.of === shown
  return (
    <fieldset className="folder-tree">
      <legend>{[root, ...trail].map(({ name }) => name).join(' / ')}</legend>
      {trail.length > 0 && (
        <button type="button" className="link-button" onClick={() => go(trail.slice(0, -1))}>
          ← Dossier parent
        </button>
      )}
      <div role="status">
        {problem}
        {!problem && !ready && 'Lecture du dossier…'}
        {!problem && ready && content.folders.length + content.files.length === 0 && 'Ce dossier est vide.'}
      </div>
      {!problem && ready && (
        <ul>
          {content.folders.map((folder) => (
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
          {content.files.map((handle) => {
            const path = pathOf(handle.name)
            return (
              <li key={handle.name}>
                <label className="claim">
                  <input
                    type="checkbox"
                    checked={picked.some((file) => file.path === path)}
                    onChange={(event) =>
                      onChange(
                        event.target.checked ? [...picked, { path, handle }] : picked.filter((file) => file.path !== path),
                      )
                    }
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
