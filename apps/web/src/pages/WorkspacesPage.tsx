import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ask, failureText, send, UNAVAILABLE, type ApiResult } from '../api.ts'
import { proposeAppearance, SpaceIcon, toneOf } from '../appearance.tsx'
import assistantMail from '../assets/assistant-mail.svg'
import { ContextPanel } from '../components/ContextPanel.tsx'
import { checkIdentity, IdentityFields, NAME_TAKEN, type Identity, type IdentityErrors } from '../components/IdentityFields.tsx'
import { usePageHeading } from '../components/PageCard.tsx'
import { Panel } from '../components/Panel.tsx'
import { SpaceWizard } from '../components/SpaceWizard.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import {
  inheritedByChild,
  nothingInherited,
  useSpaceContext,
  type Answers,
  type ContextInput,
} from '../context.ts'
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

type Action = 'create' | 'edit' | 'context' | 'delete'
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
  const seesAssistants = claims.includes('ASSISTANT:READ')
  const { context, failed } = useSpaceContext(selected?.id, workspaces, load)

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

  /** Texte que donneraient ces réponses, sans rien enregistrer. */
  const generateIn = (parentId: string | null) => async (answers: Answers) => {
    const answer = await ask<{ instructions: string }>('POST', '/api/workspaces/instructions', { parentId, answers })
    if (answer.result === 'ok') return answer.data.instructions
    return (await refusal(answer.result)) ?? { ok: false, text: explain(answer.result) }
  }

  async function create(parentId: string | null, identity: Identity, context: ContextInput) {
    const name = identity.name.trim()
    const result = await send('POST', '/api/workspaces', { ...identity, name, parentId, context })
    if (result === 'name_taken') return result
    const refused = await refusal(result)
    if (refused) return refused
    const next = await load()
    if (result === 'ok') unfold(parentId)
    // Un nouvel espace s'ouvre aussitôt. Son nom est unique à cet endroit.
    const isNew = (row: Workspace) => row.parentId === parentId && row.name === name.normalize('NFC')
    const created = result === 'ok' ? next?.workspaces.find(isNew) : undefined
    if (created) await navigate(address(created.id))
    return finish(result, `L’espace « ${name} » est créé.`, created ? linkId(created.id) : ADD_BUTTON)
  }

  async function edit(space: Space, next: Identity, parentId: string | null) {
    const name = next.name.trim()
    const description = next.description.trim()
    // Seul ce qui change est envoyé, pour ne pas annuler la modification d'un collègue.
    const change = {
      ...(name !== space.name && { name }),
      ...(description !== space.description && { description }),
      ...(next.icon !== space.icon && { icon: next.icon }),
      ...(next.color !== space.color && { color: next.color }),
      ...(parentId !== space.parentId && { parentId }),
    }
    if (Object.keys(change).length === 0) return void close(menuId(space.id))
    return update(space, change, `L’espace « ${name} » est modifié.`, () => unfold(parentId))
  }

  async function update(space: Space, change: object, success: string, then?: () => void) {
    const result = await send('PATCH', `/api/workspaces/${space.id}`, change)
    const refused = await refusal(result)
    if (refused) return refused
    await load()
    if (result === 'ok') then?.()
    return finish(result, success, menuId(space.id))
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
              <SpaceIcon icon={space.icon} color={space.color} />
              <span>{space.name}</span>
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
    const renderCreation = (parent: Space | undefined) => {
      const siblings = parent?.children ?? tree
      const parentId = parent?.id ?? null
      return (
        <SpaceWizard
          title={parent ? `Nouvel espace dans « ${parent.name} »` : 'Nouvel espace de travail'}
          main={!parent}
          submitLabel="Créer l’espace"
          inherited={parent && context ? inheritedByChild(parent, context) : nothingInherited}
          identity={{ name: '', ...proposeAppearance(parent, tree.length) }}
          isTaken={(name) => siblings.some((space) => sameName(space.name, name))}
          generate={generateIn(parentId)}
          onSubmit={async (input, identity) => identity && create(parentId, identity, input)}
          onCancel={cancel}
        />
      )
    }
    if (form === 'add') return renderCreation(undefined)
    if (!selected) return undefined
    if (form === 'edit') {
      return (
        <EditForm
          space={selected}
          places={destinations(tree, selected.id)}
          onSubmit={(identity, parentId) => edit(selected, identity, parentId)}
          onCancel={cancel}
        />
      )
    }
    // Les réponses héritées viennent du contexte de l'espace affiché.
    if (form !== 'delete' && !context) return <p role="status">{failed ? UNAVAILABLE : 'Chargement…'}</p>
    if (form === 'create') return renderCreation(selected)
    if (form === 'context' && context) {
      return (
        <SpaceWizard
          title={`Contexte de « ${selected.name} »`}
          submitLabel="Enregistrer"
          inherited={context.inherited}
          current={context}
          generate={generateIn(selected.parentId)}
          onSubmit={(input) =>
            update(selected, { context: input }, `Le contexte de « ${selected.name} » est enregistré.`)
          }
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
    <Board side={side} aside={selected && seesAssistants && <ToValidate />}>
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
            <h2>
              <SpaceIcon icon={selected.icon} color={selected.color} />
              <span>{selected.name}</span>
            </h2>
            {seesAssistants && <span className="on-stage">Aucun assistant en scène</span>}
          </div>
          {selected.description && <p className="space-description">{selected.description}</p>}
        </>
      )}
      {/* La clé vide le formulaire quand on change d'action ou d'espace. */}
      {form && (
        <div className="space-form" key={`${form} ${selected?.id}`}>
          {renderForm()}
        </div>
      )}
      {selected && !form && (
        <ContextPanel
          context={context}
          failed={failed}
          onEdit={
            claims.includes('WORKSPACE:WRITE') ? () => open({ action: 'context', id: selected.id }) : undefined
          }
        />
      )}
      {selected && form !== 'add' && <Content space={selected} linkTo={linkTo} />}
      {!selected && !form && (
        <>
          <h2>Aucun espace de travail</h2>
          <p>
            {claims.includes('WORKSPACE:CREATE')
              ? 'Ajoutez le premier pour y ranger vos projets et vos assistants.'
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

  const useful = ['WORKSPACE:CREATE', 'WORKSPACE:WRITE', 'WORKSPACE:DELETE', 'ASSISTANT:CREATE']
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
          {claims.includes('ASSISTANT:CREATE') && (
            <button type="button" aria-disabled="true">
              Créer un assistant <span className="soon">Bientôt</span>
            </button>
          )}
          {item('WORKSPACE:WRITE', 'edit', 'Modifier')}
          {item('WORKSPACE:WRITE', 'context', 'Modifier le contexte')}
          {item('WORKSPACE:DELETE', 'delete', 'Supprimer')}
        </div>
      )}
    </div>
  )
}

type ContentProps = { space: Space; linkTo: (space: Space) => { to: string; onClick: () => void } }

/**
 * Sous-espaces et assistants partassistant la même grille : un dossier pour un espace,
 * un personnage pour un assistant. Les assistants n'existent pas encore :
 * leurs zones disent ce qui y apparaîtra, sans donnée inventée.
 */
function Content({ space, linkTo }: ContentProps) {
  const seesAssistants = useUser().claims.includes('ASSISTANT:READ')
  return (
    <>
      {!seesAssistants && space.children.length === 0 && <p className="empty">Aucun sous-espace pour l’instant.</p>}
      <ul className="cards">
        {space.children.map((child) => {
          const inside = countInside(child)
          return (
            <li key={child.id}>
              <Link {...linkTo(child)} className="card-item space-card" style={toneOf(child.color)}>
                <SpaceIcon icon={child.icon} />
                <strong>{child.name}</strong>
                {child.description && <span className="space-summary">{child.description}</span>}
                <span className="space-inside">
                  {inside === 0 ? 'Aucun sous-espace' : `${inside} sous-espace${inside > 1 ? 's' : ''}`}
                </span>
                <span className="space-open">Ouvrir</span>
              </Link>
            </li>
          )
        })}
        {seesAssistants && (
          <li className="card-item assistant-card">
            <img src={assistantMail} alt="" />
            <strong>Votre premier assistant</strong>
            <span>Il s’installera ici. La création d’assistants arrive bientôt.</span>
          </li>
        )}
      </ul>
      {seesAssistants && (
        <>
          <h3>Aujourd’hui</h3>
          <p className="today">Rien pour l’instant. Vous verrez ici ce que font vos assistants, heure par heure.</p>
        </>
      )}
    </>
  )
}

function ToValidate() {
  return (
    <section className="board-aside" aria-labelledby="a-valider">
      <h2 id="a-valider">À valider</h2>
      <p>Rien à valider. Quand un assistant aura besoin de votre accord, sa demande s’affichera ici.</p>
    </section>
  )
}

function explain(result: ApiResult): string {
  switch (result) {
    case 'name_taken':
      return NAME_TAKEN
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
    case 'missing_answer':
      return 'Une réponse héritée n’existe plus. Revenez aux questions pour compléter le contexte.'
    default:
      return failureText(result)
  }
}

/** Même règle que le backend : majuscules et écriture des accents ne comptent pas. */
const sameName = (a: string, b: string) =>
  a.toLowerCase() === b.trim().normalize('NFC').toLowerCase()

type EditFormProps = {
  space: Space
  /** Emplacements possibles. */
  places: { id: string; path: string }[]
  onSubmit: (identity: Identity, parentId: string | null) => Promise<Notice | undefined>
  onCancel: () => void
}

function EditForm({ space, places, onSubmit, onCancel }: EditFormProps) {
  const id = useId()
  const [identity, setIdentity] = useState<Identity>(space)
  const [parentId, setParentId] = useState(space.parentId)
  const [errors, setErrors] = useState<IdentityErrors>()

  async function submit() {
    const found = checkIdentity(identity)
    setErrors(found)
    return found ? undefined : onSubmit(identity, parentId)
  }

  return (
    <Panel title={`Modifier « ${space.name} »`} onCancel={onCancel}>
      <SubmitForm submitLabel="Enregistrer" sendingLabel="Enregistrement…" onSubmit={submit}>
        <IdentityFields value={identity} errors={errors} onChange={setIdentity} />
        <div className="field">
          <label htmlFor={id}>Emplacement</label>
          <select id={id} value={parentId ?? ''} onChange={(event) => setParentId(event.target.value || null)}>
            <option value="">Aucun espace parent</option>
            {places.map((place) => (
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
