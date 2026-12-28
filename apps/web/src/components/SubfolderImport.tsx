import { useCallback, useEffect, useState } from 'react'
import { explainFolder, readContent, type Directory } from '../folders/local.ts'
import { safeName, sameName } from '../folders/names.ts'
import { readLink } from '../folders/storage.ts'
import type { Folder } from '../folders/useFolder.ts'
import { useUser } from '../session.tsx'
import type { Space } from '../tree.ts'
import { SubmitForm, type Notice } from './SubmitForm.tsx'

const MAX_DEPTH = 10
const MAX_NAME = 100

export type FolderInput = { name: string; children: FolderInput[] }
export type ImportedFolder = { id: string; children: ImportedFolder[] }
/** Crée les sous-espaces, enregistre leurs dossiers avec `onCreated`, puis relit la liste. Renvoie un refus s'il y en a un. */
export type CreateSpaces = (
  space: Space,
  folders: FolderInput[],
  onCreated: (created: ImportedFolder[]) => Promise<void>,
) => Promise<Notice | undefined>

/** Sous-dossier lu. `space` : espace qui l'utilise déjà. `problem` : raison de ne pas pouvoir le reprendre. */
type Item = { key: string; directory: Directory; space?: Space; problem?: string }

type SubfolderImportProps = {
  directory: Directory
  space: Space
  /** Niveau de cet espace dans l'arborescence. */
  depth: number
  folder: Folder
  onCreateSpaces: CreateSpaces
  onClose: (notice?: Notice) => void
}

/** Sous-dossiers à cocher pour en faire des sous-espaces. Chaque niveau n'est lu que lorsqu'on l'ouvre. */
export function SubfolderImport({ directory, space, depth, folder, onCreateSpaces, onClose }: SubfolderImportProps) {
  const userId = useUser().id
  // L'espace est relu pendant que des travaux tournent : la liste, elle, ne doit pas bouger.
  const [start] = useState({ directory, space })
  // Contenu des dossiers déjà ouverts. La clé vide est le dossier de l'espace.
  const [items, setItems] = useState<Record<string, Item[]>>({})
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [problem, setProblem] = useState<string>()

  const read = useCallback(
    async (key: string, from: Directory, owner: Space | undefined) => {
      try {
        const { folders } = await readContent(from)
        const users = await Promise.all(
          (owner?.children ?? []).map(async (child) => ({
            child,
            name: (await readLink(userId, child.id))?.name ?? safeName(child.name),
          })),
        )
        const list = folders.map((found): Item => {
          const user = users.find(({ name }) => sameName(name, found.name))?.child
          const refusal = user ? undefined : problemWith(found.name, owner)
          return {
            key: `${key}/${found.name}`,
            directory: found,
            ...(user && { space: user }),
            ...(refusal && { problem: refusal }),
          }
        })
        setItems((current) => ({ ...current, [key]: list }))
      } catch (error) {
        setProblem(explainFolder(error))
      }
    },
    [userId],
  )

  useEffect(() => {
    void read('', start.directory, start.space)
  }, [read, start])

  function toggle({ key, directory, space }: Item) {
    if (!items[key]) return void read(key, directory, space)
    const next = new Set(closed)
    if (!next.delete(key)) next.add(key)
    setClosed(next)
  }

  /** Un sous-espace a besoin de son parent : cocher coche les parents, décocher décoche ce qu'il contient. */
  function check(key: string, on: boolean) {
    const related = (other: string) => (on ? key.startsWith(`${other}/`) : other.startsWith(`${key}/`))
    const all = Object.values(items).flat().filter((item) => !item.space)
    const next = new Set(checked)
    for (const item of all) {
      if (item.key !== key && !related(item.key)) continue
      if (on) next.add(item.key)
      else next.delete(item.key)
    }
    setChecked(next)
  }

  /** Dossiers cochés d'un niveau, et espaces existants qui en contiennent. */
  const chosenIn = (key: string): Item[] =>
    (items[key] ?? []).filter((item) => checked.has(item.key) || (item.space && chosenIn(item.key).length > 0))
  const toInput = (key: string): FolderInput[] =>
    chosenIn(key).map((item) => ({
      // Un espace existant est désigné par son nom, qui peut différer de celui de son dossier.
      name: item.space?.name ?? item.directory.name,
      children: toInput(item.key),
    }))

  async function remember(key: string, created: ImportedFolder[]) {
    for (const [index, item] of chosenIn(key).entries()) {
      const { id, children } = created[index]!
      await folder.linkChild(id, item.directory.name)
      await remember(item.key, children)
    }
  }

  async function submit(): Promise<Notice | undefined> {
    if (checked.size === 0) return { ok: false, text: 'Cochez au moins un sous-dossier.' }
    const refused = await onCreateSpaces(space, toInput(''), (created) => remember('', created))
    if (refused) return refused
    const { size } = checked
    onClose({ ok: true, text: size === 1 ? '1 sous-espace est créé.' : `${size} sous-espaces sont créés.` })
    return undefined
  }

  function renderLevel(key: string, level: number) {
    const list = items[key]
    if (!list) return null
    if (list.length === 0) return <p className="hint">Aucun sous-dossier.</p>
    return (
      <ul>
        {list.map((item) => {
          const { directory, space, problem } = item
          const open = Boolean(items[item.key]) && !closed.has(item.key)
          return (
            <li key={item.key}>
              <div className="folder-row">
                {level < MAX_DEPTH && !problem ? (
                  <button
                    type="button"
                    className="folder-toggle"
                    aria-expanded={open}
                    aria-label={`Sous-dossiers de ${directory.name}`}
                    onClick={() => toggle(item)}
                  >
                    {open ? '▾' : '▸'}
                  </button>
                ) : (
                  <span className="folder-toggle" />
                )}
                <label className="claim">
                  <input
                    type="checkbox"
                    checked={Boolean(space) || checked.has(item.key)}
                    disabled={Boolean(space ?? problem)}
                    onChange={(event) => check(item.key, event.target.checked)}
                  />
                  <span>
                    {directory.name}
                    {space && <span className="hint block">Déjà utilisé par l’espace « {space.name} »</span>}
                    {problem && <span className="hint block">{problem}</span>}
                  </span>
                </label>
              </div>
              {open && renderLevel(item.key, level + 1)}
            </li>
          )
        })}
      </ul>
    )
  }

  if (problem) return <p className="notice notice-error" role="alert">{problem}</p>
  const list = items['']
  if (!list) return <p role="status">Lecture du dossier…</p>
  const cancel = (label: string) => (
    <div className="panel-links">
      <button type="button" className="link-button" onClick={() => onClose()}>
        {label}
      </button>
    </div>
  )
  if (list.length === 0) {
    return (
      <>
        <p>Ce dossier ne contient aucun sous-dossier.</p>
        {cancel('Fermer')}
      </>
    )
  }
  return (
    <div className="folder-import">
      <SubmitForm submitLabel="Créer les sous-espaces" sendingLabel="Création…" onSubmit={submit}>
        <fieldset className="folder-tree">
          <legend>Quels sous-dossiers deviennent des sous-espaces ?</legend>
          <p className="hint">Leurs noms seront visibles des membres de votre organisation. Leurs fichiers, non.</p>
          {renderLevel('', depth + 1)}
        </fieldset>
      </SubmitForm>
      {cancel('Plus tard')}
    </div>
  )
}

function problemWith(name: string, owner: Space | undefined): string | undefined {
  if (name.length > MAX_NAME) return `Son nom dépasse ${MAX_NAME} caractères.`
  if (!name.trim() || /\p{Cc}/u.test(name)) return 'Son nom ne convient pas à un espace.'
  if (owner?.children.some((child) => sameName(child.name, name.trim()))) return 'Un autre espace porte déjà ce nom.'
  return undefined
}
