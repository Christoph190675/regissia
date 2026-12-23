import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { failureText, send, UNAVAILABLE, type ApiResult } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { OrganizationLabel } from '../components/OrganizationLabel.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { useListing } from '../listing.ts'
import { useOrganization, useSession, useUser } from '../session.tsx'
import { buildTree, countInside, destinations, type Folder, type Workspace } from '../tree.ts'

export function WorkspacesPage() {
  const organization = useOrganization()
  const { data, failed, load } = useListing<{ workspaces: Workspace[] }>('/api/workspaces')
  return (
    <PageCard title="Espaces de travail" wide>
      <OrganizationLabel organization={organization} />
      <div className="section">
        {failed && (
          <p className="notice notice-error" role="alert">
            {UNAVAILABLE}
          </p>
        )}
        {!failed && !data && <p role="status">Chargement…</p>}
        {/* Changer d'organisation referme les formulaires ouverts sur l'ancienne. */}
        {!failed && data && <Tree key={organization.id} workspaces={data.workspaces} load={load} />}
      </div>
    </PageCard>
  )
}

type Action = 'create' | 'rename' | 'move' | 'delete'
/** Dossier dont le menu est ouvert, et action choisie. `null` : nouveau dossier à la racine. */
type Opened = { id: string | null; action?: Action }

const NEW_FOLDER = 'nouveau-dossier'
const menuId = (id: string) => `menu-${id}`

function Tree({ workspaces, load }: { workspaces: Workspace[]; load: () => Promise<void> }) {
  const { reload } = useSession()
  const { claims } = useUser()
  const [opened, setOpened] = useState<Opened>()
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState<Notice>()
  const focusNext = useRef<string>(undefined)
  const tree = buildTree(workspaces)
  const can = (claim: string) => claims.includes(`WORKSPACE:${claim}`)

  // Le formulaire disparaît une fois l'action faite : le clavier reprend sur le bouton d'où elle vient.
  useEffect(() => {
    if (!focusNext.current) return
    const target = document.getElementById(focusNext.current) ?? document.getElementById(NEW_FOLDER)
    target?.focus()
    focusNext.current = undefined
  })

  function open(next: Opened | undefined) {
    setNotice(undefined)
    setOpened(next)
  }

  function close(focus: string) {
    focusNext.current = focus
    open(undefined)
  }

  function toggle(id: string) {
    const next = new Set(closed)
    if (!next.delete(id)) next.add(id)
    setClosed(next)
  }

  /** Suite d'une action : message sous le formulaire s'il reste ouvert, sinon au-dessus des dossiers. */
  async function finish(result: ApiResult, success: string, focus: string): Promise<Notice | undefined> {
    if (result === 'signed_out' || result === 'forbidden') {
      await reload()
      return { ok: false, text: failureText(result) }
    }
    if (result !== 'ok' && result !== 'not_found' && result !== 'not_empty') {
      return { ok: false, text: explain(result) }
    }
    // Quelqu'un d'autre a pu modifier les dossiers : la liste est relue dans tous les cas.
    await load()
    close(focus)
    setNotice(result === 'ok' ? { ok: true, text: success } : { ok: false, text: explain(result) })
    return undefined
  }

  const reopen = (id: string | null) => {
    if (!id || !closed.has(id)) return
    toggle(id)
  }

  async function create(name: string, parentId: string | null) {
    const result = await send('POST', '/api/workspaces', { name, parentId })
    if (result === 'ok') reopen(parentId)
    return finish(result, `Le dossier « ${name} » est créé.`, parentId ? menuId(parentId) : NEW_FOLDER)
  }

  async function rename(folder: Folder, name: string) {
    const result = await send('PATCH', `/api/workspaces/${folder.id}`, { name })
    return finish(result, `Le dossier s’appelle maintenant « ${name} ».`, menuId(folder.id))
  }

  async function move(folder: Folder, parentId: string | null) {
    const result = await send('PATCH', `/api/workspaces/${folder.id}`, { parentId })
    if (result === 'ok') reopen(parentId)
    return finish(result, `Le dossier « ${folder.name} » est déplacé.`, menuId(folder.id))
  }

  async function remove(folder: Folder) {
    const withChildren = folder.children.length > 0
    const result = await send('DELETE', `/api/workspaces/${folder.id}?withChildren=${withChildren}`)
    const focus = result === 'ok' && folder.parentId ? folder.parentId : folder.id
    return finish(result, `Le dossier « ${folder.name} » est supprimé.`, menuId(focus))
  }

  const actions: [Action, string][] = [
    ...(can('CREATE') ? [['create', 'Créer un sous-dossier'] as [Action, string]] : []),
    ...(can('WRITE')
      ? ([
          ['rename', 'Renommer'],
          ['move', 'Déplacer'],
        ] as [Action, string][])
      : []),
    ...(can('DELETE') ? [['delete', 'Supprimer'] as [Action, string]] : []),
  ]

  function renderPanel(folder: Folder) {
    const cancel = () => close(menuId(folder.id))
    switch (opened?.action) {
      case 'create':
        return (
          <NameForm
            label="Nom du sous-dossier"
            submitLabel="Créer"
            onSubmit={(name) => create(name, folder.id)}
            onCancel={cancel}
          />
        )
      case 'rename':
        return (
          <NameForm
            label="Nouveau nom"
            submitLabel="Renommer"
            initial={folder.name}
            onSubmit={(name) => rename(folder, name)}
            onCancel={cancel}
          />
        )
      case 'move':
        return <MoveForm folder={folder} tree={tree} onSubmit={(id) => move(folder, id)} onCancel={cancel} />
      case 'delete':
        return <DeleteForm folder={folder} onSubmit={() => remove(folder)} onCancel={cancel} />
      default:
        return (
          <div className="folder-actions">
            {actions.map(([action, label]) => (
              <button
                key={action}
                type="button"
                className="link-button"
                onClick={() => open({ id: folder.id, action })}
              >
                {label}
              </button>
            ))}
          </div>
        )
    }
  }

  const renderFolders = (folders: Folder[]) =>
    folders.map((folder) => {
      const { id, name, children } = folder
      const expanded = !closed.has(id)
      return (
        <li key={id}>
          <div className="folder">
            {children.length > 0 ? (
              <button
                type="button"
                className="folder-toggle"
                aria-expanded={expanded}
                aria-label={`Contenu de ${name}`}
                onClick={() => toggle(id)}
              >
                {expanded ? '▾' : '▸'}
              </button>
            ) : (
              <span className="folder-space" />
            )}
            <span className="folder-name">{name}</span>
            {actions.length > 0 && (
              <button
                type="button"
                id={menuId(id)}
                className="folder-menu"
                aria-expanded={opened?.id === id}
                aria-label={`Actions sur ${name}`}
                onClick={() => open(opened?.id === id ? undefined : { id })}
              >
                ⋯
              </button>
            )}
          </div>
          {opened?.id === id && <div className="folder-panel">{renderPanel(folder)}</div>}
          {children.length > 0 && expanded && <ul>{renderFolders(children)}</ul>}
        </li>
      )
    })

  return (
    <>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {can('CREATE') && (
        <div className="tree-top">
          <button
            type="button"
            id={NEW_FOLDER}
            className="button"
            aria-expanded={opened?.id === null}
            onClick={() => open(opened?.id === null ? undefined : { id: null })}
          >
            Nouveau dossier
          </button>
        </div>
      )}
      {opened?.id === null && (
        <div className="folder-panel">
          <NameForm
            label="Nom du dossier"
            submitLabel="Créer"
            onSubmit={(name) => create(name, null)}
            onCancel={() => close(NEW_FOLDER)}
          />
        </div>
      )}
      {tree.length === 0 ? (
        <p>
          Aucun dossier pour l’instant.
          {can('CREATE') && ' Créez le premier pour organiser le travail de votre organisation.'}
        </p>
      ) : (
        <ul className="tree">{renderFolders(tree)}</ul>
      )}
    </>
  )
}

function explain(result: ApiResult): string {
  switch (result) {
    case 'name_taken':
      return 'Un dossier porte déjà ce nom à cet endroit.'
    case 'too_deep':
      return 'Les dossiers peuvent s’emboîter sur 10 niveaux au maximum.'
    case 'too_many_workspaces':
      return 'Votre organisation a atteint la limite de 1 000 dossiers.'
    case 'invalid_move':
      return 'Un dossier ne peut pas être placé dans lui-même.'
    case 'not_found':
      return 'Ce dossier ou sa destination n’existe plus. La liste est à jour.'
    case 'not_empty':
      return 'Quelqu’un vient d’ajouter un sous-dossier dans ce dossier. Il n’a pas été supprimé.'
    default:
      return failureText(result)
  }
}

/** Place le curseur dans le formulaire dès qu'il s'ouvre, et ajoute « Annuler ». */
function Panel({ onCancel, children }: { onCancel: () => void; children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    container.current?.querySelector<HTMLElement>('input, select, [tabindex]')?.focus()
  }, [])
  return (
    <div ref={container}>
      {children}
      <button type="button" className="link-button" onClick={onCancel}>
        Annuler
      </button>
    </div>
  )
}

type NameFormProps = {
  label: string
  submitLabel: string
  initial?: string
  onSubmit: (name: string) => Promise<Notice | undefined>
  onCancel: () => void
}

function NameForm({ label, submitLabel, initial = '', onSubmit, onCancel }: NameFormProps) {
  const [error, setError] = useState<string>()

  async function submit(data: FormData) {
    const name = String(data.get('name')).trim()
    setError(name ? undefined : 'Indiquez un nom.')
    return name ? onSubmit(name) : undefined
  }

  return (
    <Panel onCancel={onCancel}>
      <SubmitForm submitLabel={submitLabel} sendingLabel="Enregistrement…" onSubmit={submit}>
        <Field label={label} name="name" autoComplete="off" maxLength={100} defaultValue={initial} error={error} />
      </SubmitForm>
    </Panel>
  )
}

type MoveFormProps = {
  folder: Folder
  tree: Folder[]
  onSubmit: (parentId: string | null) => Promise<Notice | undefined>
  onCancel: () => void
}

function MoveForm({ folder, tree, onSubmit, onCancel }: MoveFormProps) {
  const id = useId()
  return (
    <Panel onCancel={onCancel}>
      <SubmitForm
        submitLabel="Déplacer"
        sendingLabel="Déplacement…"
        onSubmit={(data) => onSubmit(String(data.get('parentId')) || null)}
      >
        <div className="field">
          <label htmlFor={id}>Déplacer « {folder.name} » vers</label>
          <select id={id} name="parentId" defaultValue={folder.parentId ?? ''}>
            <option value="">La racine</option>
            {destinations(tree, folder.id).map((place) => (
              <option key={place.id} value={place.id}>
                {place.path}
              </option>
            ))}
          </select>
        </div>
      </SubmitForm>
    </Panel>
  )
}

type DeleteFormProps = { folder: Folder; onSubmit: () => Promise<Notice | undefined>; onCancel: () => void }

function DeleteForm({ folder, onSubmit, onCancel }: DeleteFormProps) {
  const inside = countInside(folder)
  return (
    <Panel onCancel={onCancel}>
      <SubmitForm submitLabel="Supprimer définitivement" sendingLabel="Suppression…" danger onSubmit={onSubmit}>
        {/* Le clavier arrive sur la question, pas sur le bouton qui supprime. */}
        <p tabIndex={-1}>
          Supprimer « {folder.name} »
          {inside > 0 && (
            <strong>{inside === 1 ? ' et son sous-dossier' : ` et les ${inside} dossiers qu’il contient`}</strong>
          )}{' '}
          ? Vous ne pourrez pas revenir en arrière.
        </p>
      </SubmitForm>
    </Panel>
  )
}
