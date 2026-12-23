import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { failureText, send, UNAVAILABLE, type ApiResult } from '../api.ts'
import agentMail from '../assets/agent-mail.svg'
import { Field } from '../components/Field.tsx'
import { usePageHeading } from '../components/PageCard.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { useListing } from '../listing.ts'
import { useOrganization, useSession, useUser } from '../session.tsx'
import { buildTree, countInside, destinations, pathTo, type Space, type Workspace } from '../tree.ts'

type Listing = { workspaces: Workspace[] }
type Load = () => Promise<Listing | undefined>

export function WorkspacesPage() {
  const organization = useOrganization()
  const heading = usePageHeading('Espaces de travail')
  const { data, failed, load } = useListing<Listing>('/api/workspaces')
  const title = (
    <h1 ref={heading} tabIndex={-1}>
      <span className="visually-hidden">Espaces de travail : </span>
      {organization.name}
    </h1>
  )
  if (failed || !data) {
    return (
      <Board side={title}>
        {failed ? (
          <p className="notice notice-error" role="alert">
            {UNAVAILABLE}
          </p>
        ) : (
          <p role="status">Chargement…</p>
        )}
      </Board>
    )
  }
  // Changer d'organisation referme les formulaires ouverts sur l'ancienne.
  return <Dashboard key={organization.id} title={title} workspaces={data.workspaces} load={load} />
}

type BoardProps = { side: ReactNode; aside?: ReactNode; children: ReactNode }

function Board({ side, aside, children }: BoardProps) {
  return (
    <div className="board">
      <section className="board-side" aria-label="Liste des espaces">
        {side}
        <span className="hint organization">Id : {useOrganization().id}</span>
      </section>
      <section className="board-main" aria-label="Contenu de l’espace">
        {children}
      </section>
      {aside}
    </div>
  )
}

type Action = 'create' | 'edit' | 'delete'
/** Formulaire ouvert : une action sur un espace, ou l'ajout d'un espace à la racine. */
type Opened = 'add' | { action: Action; id: string }

const ADD_BUTTON = 'ajouter-espace'
const menuId = (id: string) => `menu-${id}`
const linkId = (id: string) => `espace-${id}`
const address = (id: string) => `/espaces/${id}`

function Dashboard({ title, workspaces, load }: { title: ReactNode; workspaces: Workspace[]; load: Load }) {
  const { reload } = useSession()
  const { claims } = useUser()
  const navigate = useNavigate()
  const { id: wanted } = useParams()
  const [opened, setOpened] = useState<Opened>()
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState<Notice>()
  const focusNext = useRef<string>(undefined)

  const tree = buildTree(workspaces)
  const found = pathTo(tree, wanted)
  // Sans choix, ou si l'espace demandé n'existe plus, le premier est affiché.
  const path = found.length > 0 ? found : tree.slice(0, 1)
  const selected = path.at(-1)
  const seesAgents = claims.includes('AGENT:READ')

  // Le formulaire disparaît une fois l'action faite : le clavier reprend là où elle a commencé.
  useEffect(() => {
    if (!focusNext.current) return
    const target =
      document.getElementById(focusNext.current) ??
      document.getElementById(ADD_BUTTON) ??
      document.querySelector<HTMLElement>('h1')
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

  /** Déplie un espace et ses parents, pour que ce qu'il contient soit visible dans la liste. */
  function unfold(id: string | null) {
    const shown = pathTo(tree, id).map((space) => space.id)
    setClosed((current) => new Set([...current].filter((other) => !shown.includes(other))))
  }

  /** Une action choisie dans l'arborescence affiche aussi l'espace concerné. */
  async function act(space: Space, action: Action) {
    if (space.id !== selected?.id) await navigate(address(space.id))
    open({ action, id: space.id })
  }

  function linkTo(space: Space) {
    return {
      to: address(space.id),
      onClick: () => {
        open(undefined)
        unfold(space.parentId)
      },
    }
  }

  /** Message d'un refus qui laisse le formulaire ouvert, ou rien si l'action est terminée. */
  async function refusal(result: ApiResult): Promise<Notice | undefined> {
    if (result === 'ok' || result === 'not_found' || result === 'not_empty') return undefined
    if (result === 'signed_out' || result === 'forbidden') await reload()
    return { ok: false, text: explain(result) }
  }

  function finish(result: ApiResult, success: string, focus: string) {
    close(focus)
    setNotice(result === 'ok' ? { ok: true, text: success } : { ok: false, text: explain(result) })
    return undefined
  }

  async function create(name: string, parentId: string | null) {
    const result = await send('POST', '/api/workspaces', { name, parentId })
    const refused = await refusal(result)
    if (refused) return refused
    const next = await load()
    if (result === 'ok') unfold(parentId)
    // Un nouvel espace à la racine s'ouvre aussitôt. Son nom y est unique.
    const isNew = (row: Workspace) => row.parentId === null && row.name === name.normalize('NFC')
    const created = parentId ? undefined : next?.workspaces.find(isNew)
    if (created) await navigate(address(created.id))
    return finish(result, `L’espace « ${name} » est créé.`, created ? linkId(created.id) : parentId ? menuId(parentId) : ADD_BUTTON)
  }

  async function edit(space: Space, name: string, parentId: string | null) {
    // Seul ce qui change est envoyé, pour ne pas annuler la modification d'un collègue.
    const change = {
      ...(name !== space.name && { name }),
      ...(parentId !== space.parentId && { parentId }),
    }
    if (Object.keys(change).length === 0) return void close(menuId(space.id))
    const result = await send('PATCH', `/api/workspaces/${space.id}`, change)
    const refused = await refusal(result)
    if (refused) return refused
    await load()
    if (result === 'ok') unfold(parentId)
    return finish(result, `L’espace « ${name} » est modifié.`, menuId(space.id))
  }

  async function remove(space: Space) {
    const withChildren = space.children.length > 0
    const result = await send('DELETE', `/api/workspaces/${space.id}?withChildren=${withChildren}`)
    const refused = await refusal(result)
    if (refused) return refused
    await load()
    if (result !== 'ok') return finish(result, '', menuId(space.id))
    await navigate(space.parentId ? address(space.parentId) : '/espaces', { replace: true })
    return finish(result, `L’espace « ${space.name} » est supprimé.`, linkId(space.parentId ?? ''))
  }

  const renderSpaces = (spaces: Space[]) =>
    spaces.map((space) => {
      const expanded = !closed.has(space.id)
      const current = space.id === selected?.id
      return (
        <li key={space.id}>
          <div className="space">
            {space.children.length > 0 && (
              <button
                type="button"
                className="space-toggle"
                aria-expanded={expanded}
                aria-label={`Sous-espaces de ${space.name}`}
                onClick={() => toggle(space.id)}
              >
                {expanded ? '▾' : '▸'}
              </button>
            )}
            <Link
              {...linkTo(space)}
              id={linkId(space.id)}
              className="space-link"
              aria-current={current ? 'page' : undefined}
            >
              {space.name}
            </Link>
            <ActionMenu space={space} onChoose={(action) => void act(space, action)} />
          </div>
          {space.children.length > 0 && expanded && <ul>{renderSpaces(space.children)}</ul>}
        </li>
      )
    })

  // Un formulaire ne concerne que l'espace affiché : ailleurs (bouton « précédent »), il se ferme.
  const form = typeof opened === 'object' ? opened.id === selected?.id && opened.action : opened

  function renderForm() {
    const cancel = () => close(form === 'add' ? ADD_BUTTON : menuId(selected?.id ?? ''))
    if (form === 'add') {
      return (
        <SpaceForm
          title="Nouvel espace de travail"
          submitLabel="Créer l’espace"
          onSubmit={(name) => create(name, null)}
          onCancel={cancel}
        />
      )
    }
    if (!selected) return undefined
    if (form === 'create') {
      return (
        <SpaceForm
          title={`Nouvel espace dans « ${selected.name} »`}
          submitLabel="Créer l’espace"
          onSubmit={(name) => create(name, selected.id)}
          onCancel={cancel}
        />
      )
    }
    if (form === 'edit') {
      return (
        <SpaceForm
          title={`Modifier « ${selected.name} »`}
          submitLabel="Enregistrer"
          space={selected}
          places={destinations(tree, selected.id)}
          onSubmit={(name, parentId) => edit(selected, name, parentId)}
          onCancel={cancel}
        />
      )
    }
    return <DeleteForm space={selected} onSubmit={() => remove(selected)} onCancel={cancel} />
  }

  const side = (
    <>
      {title}
      {claims.includes('WORKSPACE:CREATE') && (
        <button
          type="button"
          id={ADD_BUTTON}
          className="add-space"
          aria-expanded={opened === 'add'}
          onClick={() => open(opened === 'add' ? undefined : 'add')}
        >
          + Ajouter un espace
        </button>
      )}
      {tree.length > 0 && <ul className="spaces">{renderSpaces(tree)}</ul>}
    </>
  )

  return (
    <Board side={side} aside={selected && seesAgents && <ToValidate />}>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {selected && form !== 'add' && (
        <>
          {path.length > 1 && (
            <nav aria-label="Espaces parents">
              <ol className="path">
                {path.slice(0, -1).map((space) => (
                  <li key={space.id}>
                    <Link {...linkTo(space)}>{space.name}</Link>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <div className="space-title">
            <h2>{selected.name}</h2>
            {seesAgents && <span>Aucun agent en scène</span>}
          </div>
        </>
      )}
      {/* La clé vide le formulaire quand on change d'action ou d'espace. */}
      {form && (
        <div className="space-form" key={`${form} ${selected?.id}`}>
          {renderForm()}
        </div>
      )}
      {selected && form !== 'add' && <Content space={selected} linkTo={linkTo} />}
      {!selected && !form && (
        <>
          <h2>Aucun espace de travail</h2>
          <p>
            {claims.includes('WORKSPACE:CREATE')
              ? 'Ajoutez le premier pour y ranger vos projets et vos agents.'
              : 'Les espaces de votre organisation apparaîtront ici.'}
          </p>
        </>
      )}
    </Board>
  )
}

type ActionMenuProps = { space: Space; onChoose: (action: Action) => void }

/** Icône à droite d'un espace et son menu. Une action sans claim n'est pas montrée. */
function ActionMenu({ space, onChoose }: ActionMenuProps) {
  const { claims } = useUser()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const items = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) items.current?.querySelector('button')?.focus()
  }, [open])

  const useful = ['WORKSPACE:CREATE', 'WORKSPACE:WRITE', 'WORKSPACE:DELETE', 'AGENT:CREATE']
  if (!useful.some((claim) => claims.includes(claim))) return null

  const item = (claim: string, action: Action, label: string) =>
    claims.includes(claim) && (
      <button
        type="button"
        className={action === 'delete' ? 'action-danger' : undefined}
        onClick={() => {
          setOpen(false)
          onChoose(action)
        }}
      >
        {label}
      </button>
    )

  return (
    <div
      className="action-menu"
      // Peut recevoir le focus : dans Safari, un clic n'en donne pas aux boutons.
      tabIndex={-1}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        setOpen(false)
        button.current?.focus()
      }}
    >
      <button
        ref={button}
        type="button"
        id={menuId(space.id)}
        className="action-toggle"
        aria-expanded={open}
        aria-label={`Actions sur ${space.name}`}
        onClick={() => setOpen(!open)}
      >
        ⋯
      </button>
      {open && (
        <div ref={items} className="action-items" role="group" aria-label={`Actions sur ${space.name}`}>
          {item('WORKSPACE:CREATE', 'create', 'Créer un espace enfant')}
          {claims.includes('AGENT:CREATE') && (
            <button type="button" aria-disabled="true">
              Créer un agent <span className="soon">Bientôt</span>
            </button>
          )}
          {item('WORKSPACE:WRITE', 'edit', 'Modifier')}
          {item('WORKSPACE:DELETE', 'delete', 'Supprimer')}
        </div>
      )}
    </div>
  )
}

type ContentProps = { space: Space; linkTo: (space: Space) => { to: string; onClick: () => void } }

/**
 * Sous-espaces et agents partagent la même grille : un dossier pour un espace,
 * un personnage pour un agent. Les agents n'existent pas encore :
 * leurs zones disent ce qui y apparaîtra, sans donnée inventée.
 */
function Content({ space, linkTo }: ContentProps) {
  const seesAgents = useUser().claims.includes('AGENT:READ')
  return (
    <>
      {!seesAgents && space.children.length === 0 && <p className="empty">Aucun sous-espace pour l’instant.</p>}
      <ul className="cards">
        {space.children.map((child) => {
          const inside = countInside(child)
          return (
            <li key={child.id}>
              <Link {...linkTo(child)} className="card-item space-card">
                <strong>{child.name}</strong>
                <span className="space-inside">
                  {inside === 0 ? 'Aucun sous-espace' : `${inside} sous-espace${inside > 1 ? 's' : ''}`}
                </span>
                <span className="space-open">Ouvrir</span>
              </Link>
            </li>
          )
        })}
        {seesAgents && (
          <li className="card-item agent-card">
            <img src={agentMail} alt="" />
            <strong>Votre premier agent</strong>
            <span>Il s’installera ici. La création d’agents arrive bientôt.</span>
          </li>
        )}
      </ul>
      {seesAgents && (
        <>
          <h3>Aujourd’hui</h3>
          <p className="today">Rien pour l’instant. Vous verrez ici ce que font vos agents, heure par heure.</p>
        </>
      )}
    </>
  )
}

function ToValidate() {
  return (
    <section className="board-aside" aria-labelledby="a-valider">
      <h2 id="a-valider">À valider</h2>
      <p>Rien à valider. Quand un agent aura besoin de votre accord, sa demande s’affichera ici.</p>
    </section>
  )
}

function explain(result: ApiResult): string {
  switch (result) {
    case 'name_taken':
      return 'Un espace porte déjà ce nom à cet endroit.'
    case 'too_deep':
      return 'Les espaces peuvent s’emboîter sur 10 niveaux au maximum.'
    case 'too_many_workspaces':
      return 'Votre organisation a atteint la limite de 1 000 espaces.'
    case 'invalid_move':
      return 'Un espace ne peut pas être placé dans lui-même.'
    case 'not_found':
      return 'Cet espace ou son emplacement n’existe plus. La liste est à jour.'
    case 'not_empty':
      return 'Quelqu’un vient d’ajouter un sous-espace dans cet espace. Il n’a pas été supprimé.'
    default:
      return failureText(result)
  }
}

/** Place le curseur dans le formulaire dès qu'il s'ouvre, et ajoute « Annuler ». */
function Panel({ title, onCancel, children }: { title: string; onCancel: () => void; children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    container.current?.querySelector<HTMLElement>('input, select, [tabindex]')?.focus()
  }, [])
  return (
    <div ref={container}>
      <h3>{title}</h3>
      {children}
      <button type="button" className="link-button" onClick={onCancel}>
        Annuler
      </button>
    </div>
  )
}

type SpaceFormProps = {
  title: string
  submitLabel: string
  /** Espace à modifier, et emplacements possibles. Absents pour une création. */
  space?: Space
  places?: { id: string; path: string }[]
  onSubmit: (name: string, parentId: string | null) => Promise<Notice | undefined>
  onCancel: () => void
}

function SpaceForm({ title, submitLabel, space, places, onSubmit, onCancel }: SpaceFormProps) {
  const id = useId()
  const [error, setError] = useState<string>()

  async function submit(data: FormData) {
    const name = String(data.get('name')).trim()
    setError(name ? undefined : 'Indiquez un nom.')
    return name ? onSubmit(name, String(data.get('parentId') ?? '') || null) : undefined
  }

  return (
    <Panel title={title} onCancel={onCancel}>
      <SubmitForm submitLabel={submitLabel} sendingLabel="Enregistrement…" onSubmit={submit}>
        <Field
          label="Nom de l’espace"
          name="name"
          autoComplete="off"
          maxLength={100}
          defaultValue={space?.name}
          error={error}
        />
        {places && (
          <div className="field">
            <label htmlFor={id}>Emplacement</label>
            <select id={id} name="parentId" defaultValue={space?.parentId ?? ''}>
              <option value="">Aucun espace parent</option>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.path}
                </option>
              ))}
            </select>
          </div>
        )}
      </SubmitForm>
    </Panel>
  )
}

type DeleteFormProps = { space: Space; onSubmit: () => Promise<Notice | undefined>; onCancel: () => void }

function DeleteForm({ space, onSubmit, onCancel }: DeleteFormProps) {
  const inside = countInside(space)
  const others = inside === 1 ? ' et son sous-espace' : ` et ses ${inside} sous-espaces`
  return (
    <Panel title={`Supprimer « ${space.name} »`} onCancel={onCancel}>
      <SubmitForm submitLabel="Supprimer définitivement" sendingLabel="Suppression…" danger onSubmit={onSubmit}>
        {/* Le clavier arrive sur la question, pas sur le bouton qui supprime. */}
        <p tabIndex={-1}>
          Supprimer cet espace{inside > 0 && <strong>{others}</strong>} ? Vous ne pourrez pas revenir en arrière.
        </p>
      </SubmitForm>
    </Panel>
  )
}
