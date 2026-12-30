import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ask, failureText, send, UNAVAILABLE, type ApiResult } from '../api.ts'
import { proposeAppearance, SpaceIcon, toneOf } from '../appearance.tsx'
import {
  assistantAddress,
  runStatusLabels,
  useSpaceAssistants,
  type AssistantCard,
  type AssistantInput,
  type RecentRun,
} from '../assistants.ts'
import assistantInvoices from '../assets/assistant-factures.svg'
import assistantMail from '../assets/assistant-mail.svg'
import assistantSocial from '../assets/assistant-social.svg'
import { AiIcon } from '../components/AiIcon.tsx'
import { AssistantWizard } from '../components/AssistantWizard.tsx'
import { ContextPanel } from '../components/ContextPanel.tsx'
import { checkIdentity, IdentityFields, NAME_TAKEN, type Identity, type IdentityErrors } from '../components/IdentityFields.tsx'
import { FolderPanel } from '../components/FolderPanel.tsx'
import type { ImportedFolder, CreateSpaces } from '../components/SubfolderImport.tsx'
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
import { canUseFolders, ensureDirectory } from '../folders/local.ts'
import { forgetDeleted } from '../folders/storage.ts'
import { useFolder } from '../folders/useFolder.ts'
import { useListing } from '../listing.ts'
import { useOrganization, useSession, useUser } from '../session.tsx'
import { buildTree, countAssistants, countInside, destinations, pathTo, type Space, type Workspace } from '../tree.ts'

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

type BoardProps = { side: ReactNode; children: ReactNode }

function Board({ side, children }: BoardProps) {
  return (
    <div className="board">
      <section className="board-side" aria-label="Liste des espaces">
        {side}
        <span className="hint organization">Id : {useOrganization().id}</span>
      </section>
      <section className="board-main" aria-label="Contenu de l’espace">
        {children}
      </section>
    </div>
  )
}

type Action = 'create' | 'assistant' | 'edit' | 'context' | 'delete'
/** Formulaire ouvert : une action sur un espace, ou l'ajout d'un espace à la racine. */
type Opened = 'add' | { action: Action; id: string }

const ADD_BUTTON = 'ajouter-espace'
const menuId = (id: string) => `menu-${id}`
const linkId = (id: string) => `espace-${id}`
const address = (id: string) => `/espaces/${id}`

function Dashboard({ title, workspaces, load }: { title: ReactNode; workspaces: Workspace[]; load: Load }) {
  const { reload } = useSession()
  const { claims, id: userId } = useUser()
  const organizationId = useOrganization().id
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
  const onStage = useSpaceAssistants(selected?.id, seesAssistants, workspaces)

  const folder = useFolder(path)
  const hasFolder = !['loading', 'unsupported', 'none'].includes(folder.state.status)

  useEffect(() => {
    if (!canUseFolders()) return
    // Sans gravité en cas d'échec : le ménage sera fait à la prochaine lecture.
    forgetDeleted(userId, organizationId, workspaces.map(({ id }) => id)).catch(() => {})
  }, [userId, organizationId, workspaces])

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
    // Sans accès au dossier, l'espace proposera de créer son sous-dossier plus tard.
    const { state } = folder
    if (result === 'ok' && parentId === selected?.id && state.status === 'ready') {
      await ensureDirectory(state.directory, name).catch(() => {})
    }
    const next = await load()
    if (result === 'ok') unfold(parentId)
    // Un nouvel espace s'ouvre aussitôt. Son nom est unique à cet endroit.
    const isNew = (row: Workspace) => row.parentId === parentId && row.name === name.normalize('NFC')
    const created = result === 'ok' ? next?.workspaces.find(isNew) : undefined
    if (created) await navigate(address(created.id))
    return finish(result, `L’espace « ${name} » est créé.`, created ? linkId(created.id) : ADD_BUTTON)
  }

  const createSpaces: CreateSpaces = async (space, folders, onCreated) => {
    const answer = await ask<{ folders: ImportedFolder[] }>('POST', `/api/workspaces/${space.id}/import`, { folders })
    if (answer.result !== 'ok') {
      if (answer.result === 'not_found') await load()
      return (await refusal(answer.result)) ?? { ok: false, text: explain(answer.result) }
    }
    // Les espaces existent même si leur dossier n'a pas pu être retenu : il sera cherché à leur nom.
    await onCreated(answer.data.folders).catch(() => {})
    await load()
    unfold(space.id)
    return undefined
  }

  async function createAssistant(space: Space, input: AssistantInput) {
    const answer = await ask<{ id: string }>('POST', `/api/workspaces/${space.id}/assistants`, input)
    if (answer.result !== 'ok') return answer.result
    // Sans le droit de consulter, la page de l'assistant n'existe pas.
    if (seesAssistants) await navigate(assistantAddress(space.id, answer.data.id), { state: { created: true } })
    else finish('ok', `L’assistant « ${input.name} » est créé.`, menuId(space.id))
    return undefined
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
    return update(space, change, `L’espace « ${name} » est modifié.`, async () => {
      if (parentId !== space.parentId && canUseFolders()) await folder.forget(space).catch(() => {})
      unfold(parentId)
    })
  }

  async function update(space: Space, change: object, success: string, then?: () => Promise<void>) {
    const result = await send('PATCH', `/api/workspaces/${space.id}`, change)
    const refused = await refusal(result)
    if (refused) return refused
    if (result === 'ok') await then?.()
    await load()
    return finish(result, success, menuId(space.id))
  }

  async function remove(space: Space) {
    const withChildren = space.children.length > 0 || space.assistants > 0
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
          hasFolder={hasFolder}
          places={destinations(tree, selected.id)}
          onSubmit={(identity, parentId) => edit(selected, identity, parentId)}
          onCancel={cancel}
        />
      )
    }
    // Les réponses héritées viennent du contexte de l'espace affiché.
    if (form !== 'delete' && !context) return <p role="status">{failed ? UNAVAILABLE : 'Chargement…'}</p>
    if (form === 'create') return renderCreation(selected)
    if (form === 'assistant' && context) {
      return (
        <AssistantWizard
          title={`Nouvel assistant dans « ${selected.name} »`}
          submitLabel="Créer l’assistant"
          space={selected}
          context={{ text: context.instructions, complete: context.complete }}
          onSubmit={(input) => createAssistant(selected, input)}
          onCancel={cancel}
        />
      )
    }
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
    return <DeleteForm space={selected} hasFolder={hasFolder} onSubmit={() => remove(selected)} onCancel={cancel} />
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
    <Board side={side}>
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
            {onStage.assistants && <span className="on-stage">{describeStage(onStage.assistants.length)}</span>}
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
      {selected && !form && <FolderPanel key={selected.id} folder={folder} path={path} onCreateSpaces={createSpaces} />}
      {selected && form !== 'add' && (
        <Content
          space={selected}
          linkTo={linkTo}
          stage={onStage}
          onCreate={claims.includes('ASSISTANT:CREATE') ? () => open({ action: 'assistant', id: selected.id }) : undefined}
        />
      )}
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
          {item('ASSISTANT:CREATE', 'assistant', 'Créer un assistant')}
          {item('WORKSPACE:WRITE', 'edit', 'Modifier')}
          {item('WORKSPACE:WRITE', 'context', 'Modifier le contexte')}
          {item('WORKSPACE:DELETE', 'delete', 'Supprimer')}
        </div>
      )}
    </div>
  )
}

const pictures = [assistantMail, assistantInvoices, assistantSocial]

type ContentProps = {
  space: Space
  linkTo: (space: Space) => { to: string; onClick: () => void }
  stage: ReturnType<typeof useSpaceAssistants>
  /** Absent sans le droit de créer un assistant. */
  onCreate: (() => void) | undefined
}

/**
 * Sous-espaces et assistants partagent la même grille : un dossier pour un espace,
 * un personnage pour un assistant.
 */
function Content({ space, linkTo, stage, onCreate }: ContentProps) {
  const seesAssistants = useUser().claims.includes('ASSISTANT:READ')
  const { assistants, runs, failed } = stage
  return (
    <>
      {!seesAssistants && space.children.length === 0 && <p className="empty">Aucun sous-espace pour l’instant.</p>}
      <ul className="cards">
        {space.children.map((child) => (
          <li key={child.id}>
            <Link {...linkTo(child)} className="card-item space-card" style={toneOf(child.color)}>
              <SpaceIcon icon={child.icon} />
              <strong>{child.name}</strong>
              {child.description && <span className="space-summary">{child.description}</span>}
              <span className="space-inside">{describeInside(child)}</span>
              <span className="space-open">Ouvrir</span>
            </Link>
          </li>
        ))}
        {assistants?.map((assistant, index) => (
          <li key={assistant.id}>
            <AssistantLink assistant={assistant} spaceId={space.id} picture={pictures[index % pictures.length]!} />
          </li>
        ))}
        {(onCreate || assistants?.length === 0) && (
          <li className="card-item assistant-card assistant-new">
            {assistants?.length === 0 && (
              <>
                <img src={assistantMail} alt="" />
                <strong>Votre premier assistant</strong>
              </>
            )}
            {onCreate ? (
              <>
                <span>Choisissez ses compétences, et il s’en servira pour vous.</span>
                <button type="button" className="button" onClick={onCreate}>
                  Créer un assistant
                </button>
              </>
            ) : (
              <span>Les assistants de cet espace s’installeront ici.</span>
            )}
          </li>
        )}
      </ul>
      {failed && (
        <p className="notice notice-error" role="alert">
          {UNAVAILABLE}
        </p>
      )}
      {runs && <Today runs={runs} spaceId={space.id} />}
    </>
  )
}

type AssistantLinkProps = { assistant: AssistantCard; spaceId: string; picture: string }

function AssistantLink({ assistant, spaceId, picture }: AssistantLinkProps) {
  const { id, name, description, connectorName, app, icon, upload } = assistant
  return (
    <Link to={assistantAddress(spaceId, id)} className="card-item assistant-card">
      <img src={picture} alt="" />
      <strong>{name}</strong>
      <span className="space-summary">{description}</span>
      <span className="assistant-state with-icon">
        {app && <AiIcon app={app} icon={icon} />}
        <span>{connectorName ?? 'Sans connecteur'}</span>
        {upload.state === 'outdated' && <span className="badge">À renvoyer</span>}
      </span>
    </Link>
  )
}

function Today({ runs, spaceId }: { runs: RecentRun[]; spaceId: string }) {
  return (
    <>
      <h3>Aujourd’hui</h3>
      {runs.length === 0 && <p className="today">Rien pour l’instant. Vous verrez ici les travaux du jour de vos assistants.</p>}
      <ul className="today-runs">
        {runs.map((run) => (
          <li key={run.id}>
            <span>{new Date(run.createdAt).toLocaleTimeString('fr-FR', { timeStyle: 'short' })}</span>
            <span className={`run-status run-${run.status}`}>{run.waiting ? 'Accord demandé' : runStatusLabels[run.status]}</span>
            <Link to={assistantAddress(spaceId, run.assistantId)}>{run.assistantName}</Link>
            <span className="run-request">{run.request}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

function describeStage(assistants: number) {
  if (assistants === 0) return 'Aucun assistant en scène'
  return assistants === 1 ? '1 assistant en scène' : `${assistants} assistants en scène`
}

function describeInside(space: Space) {
  const spaces = countInside(space)
  const assistants = countAssistants(space)
  return [
    spaces === 0 ? 'Aucun sous-espace' : plural(spaces, 'sous-espace'),
    ...(assistants > 0 ? [plural(assistants, 'assistant')] : []),
  ].join(', ')
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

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
      return 'Quelqu’un vient d’ajouter un sous-espace ou un assistant dans cet espace. Il n’a pas été supprimé.'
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
  /** Un dossier de l'ordinateur est associé. */
  hasFolder: boolean
  /** Emplacements possibles. */
  places: { id: string; path: string }[]
  onSubmit: (identity: Identity, parentId: string | null) => Promise<Notice | undefined>
  onCancel: () => void
}

function EditForm({ space, hasFolder, places, onSubmit, onCancel }: EditFormProps) {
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
          {hasFolder && parentId !== space.parentId && (
            <p className="notice notice-warning" role="status">
              Vos fichiers resteront où ils sont.{' '}
              {parentId
                ? 'L’espace utilisera un sous-dossier de son nouveau parent.'
                : 'L’espace n’aura plus de dossier : vous pourrez lui en associer un.'}
            </p>
          )}
        </div>
      </SubmitForm>
    </Panel>
  )
}

type DeleteFormProps = { space: Space; hasFolder: boolean; onSubmit: () => Promise<Notice | undefined>; onCancel: () => void }

function DeleteForm({ space, hasFolder, onSubmit, onCancel }: DeleteFormProps) {
  const inside = countInside(space)
  const assistants = countAssistants(space)
  const lost = [
    ...(inside > 0 ? [plural(inside, 'sous-espace')] : []),
    ...(assistants > 0 ? [`${plural(assistants, 'assistant')} avec leurs résultats`] : []),
  ]
  return (
    <Panel title={`Supprimer « ${space.name} »`} onCancel={onCancel}>
      <SubmitForm submitLabel="Supprimer définitivement" sendingLabel="Suppression…" danger onSubmit={onSubmit}>
        {/* Le clavier arrive sur la question, pas sur le bouton qui supprime. */}
        <p tabIndex={-1}>
          Supprimer cet espace{lost.length > 0 && <strong> et ce qu’il contient : {lost.join(', ')}</strong>} ? Vous ne pourrez pas revenir en arrière.
          {hasFolder && ' Le dossier de votre ordinateur et ses fichiers ne seront pas supprimés.'}
        </p>
      </SubmitForm>
    </Panel>
  )
}
