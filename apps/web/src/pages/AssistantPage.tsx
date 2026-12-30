import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ask, send, UNAVAILABLE } from '../api.ts'
import type { Assistant, AssistantInput, ConnectorChoice } from '../assistants.ts'
import { competenceAddress, TO_COMPLETE, type CompetenceCard } from '../competences.ts'
import { AssistantWizard, explainAssistant, InheritedContext } from '../components/AssistantWizard.tsx'
import { AiIcon } from '../components/AiIcon.tsx'
import { ExportPanel } from '../components/ExportPanel.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { Panel } from '../components/Panel.tsx'
import { RunPanel } from '../components/RunPanel.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { canUseFolders } from '../folders/local.ts'
import { useFolder } from '../folders/useFolder.ts'
import { useListing } from '../listing.ts'
import { useOrganization, useUser } from '../session.tsx'
import { explainIncompatibility, type AssistantTool } from '../tools.ts'
import { buildTree, pathTo, type Space, type Workspace } from '../tree.ts'

export function AssistantPage() {
  const { id } = useParams()
  const organization = useOrganization()
  // Changer d'organisation ou d'assistant referme les formulaires ouverts.
  return <LoadedAssistant key={`${organization.id} ${id}`} id={id!} />
}

function LoadedAssistant({ id }: { id: string }) {
  const { data, failed, missing, load } = useListing<{ assistant: Assistant }>(`/api/assistants/${id}`)
  if (missing || !data) {
    return (
      <PageCard title={missing ? 'Assistant introuvable' : 'Assistant'}>
        <p role={failed ? 'alert' : 'status'}>
          {missing
            ? 'Il a peut-être été supprimé, ou se trouve dans une autre organisation.'
            : failed
              ? UNAVAILABLE
              : 'Chargement…'}
        </p>
        {missing && <Link to="/espaces">Revenir aux espaces de travail</Link>}
      </PageCard>
    )
  }
  return <AssistantDetails assistant={data.assistant} load={load} />
}

type Opened = 'edit' | 'competences' | 'tools' | 'delete'
type AssistantDetailsProps = { assistant: Assistant; load: () => Promise<unknown> }

function AssistantDetails({ assistant, load }: AssistantDetailsProps) {
  const { claims } = useUser()
  const navigate = useNavigate()
  const created = (useLocation().state as { created?: boolean } | null)?.created
  const [opened, setOpened] = useState<Opened>()
  const [notice, setNotice] = useState<Notice | undefined>(
    created ? { ok: true, text: `L’assistant « ${assistant.name} » est créé.` } : undefined,
  )
  const hasConnectors = useHasConnectors()
  const { workspace, context } = assistant
  const path = useSpacePath(workspace.id)
  const folder = useFolder(path)
  const back = `/espaces/${workspace.id}`

  function open(next: Opened | undefined) {
    setNotice(undefined)
    setOpened(next)
  }

  /** Referme le formulaire. Son bouton d'ouverture a disparu : le clavier reprend au titre. */
  function close() {
    open(undefined)
    document.querySelector<HTMLElement>('h1')?.focus()
  }

  async function edit(input: AssistantInput) {
    const { connector, competences } = assistant
    const known = competences.map(({ id }) => id)
    const sameCompetences = known.length === input.competenceIds.length && known.every((id) => input.competenceIds.includes(id))
    // Seul ce qui change est envoyé, pour ne pas annuler la modification d'un collègue.
    const sameTools =
      assistant.tools.length === input.tools.length &&
      assistant.tools.every(({ tool, mode }) => input.tools.some((one) => one.tool === tool && one.mode === mode))
    const change = {
      ...(input.name !== assistant.name && { name: input.name }),
      ...(input.description !== assistant.description && { description: input.description }),
      ...(input.connectorId !== (connector?.id ?? null) && { connectorId: input.connectorId }),
      ...(!sameCompetences && { competenceIds: input.competenceIds }),
      ...(!sameTools && { tools: input.tools }),
    }
    if (Object.keys(change).length > 0) {
      const result = await send('PATCH', `/api/assistants/${assistant.id}`, change)
      if (result !== 'ok') return result
      await load()
    }
    close()
    setNotice({ ok: true, text: 'L’assistant est modifié.' })
    return undefined
  }

  async function remove(): Promise<Notice | undefined> {
    const result = await send('DELETE', `/api/assistants/${assistant.id}`)
    if (result !== 'ok' && result !== 'not_found') return { ok: false, text: explainAssistant(result) }
    await navigate(back, { replace: true })
    return undefined
  }

  return (
    <PageCard title={assistant.name} full>
      <nav className="back" aria-label="Espace de l’assistant">
        <Link to={back}>← {workspace.name}</Link>
      </nav>
      <p className="space-description">{assistant.description}</p>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {!opened && (
        <div className="panel-links">
          {claims.includes('ASSISTANT:WRITE') && (
            <button type="button" className="link-button" onClick={() => open('edit')}>
              Modifier l’assistant
            </button>
          )}
          {claims.includes('ASSISTANT:DELETE') && (
            <button type="button" className="link-button" onClick={() => open('delete')}>
              Supprimer l’assistant
            </button>
          )}
        </div>
      )}
      {opened && (
        <div className="space-form">
          {opened !== 'delete' ? (
            <AssistantWizard
              title="Modifier l’assistant"
              main
              submitLabel="Enregistrer"
              space={workspace}
              context={context}
              current={assistant}
              {...(opened !== 'edit' && { only: opened })}
              onSubmit={edit}
              onCancel={close}
            />
          ) : (
            <Panel title="Supprimer l’assistant" main onCancel={close}>
              <SubmitForm submitLabel="Supprimer définitivement" sendingLabel="Suppression…" danger onSubmit={remove}>
                {/* Le clavier arrive sur la question, pas sur le bouton qui supprime. */}
                <p tabIndex={-1}>
                  Supprimer cet assistant et tous ses résultats ? Vous ne pourrez pas revenir en arrière. Les copies
                  déjà envoyées ou importées dans une IA y resteront.
                </p>
              </SubmitForm>
            </Panel>
          )}
        </div>
      )}
      <div className="assistant-page">
        <div>
          <RunPanel assistant={assistant} folder={path.length > 0 ? folder : undefined} onFinished={load} />
        </div>
        <div className="assistant-side">
          <Competences
            competences={assistant.competences}
            onChoose={claims.includes('ASSISTANT:WRITE') ? () => open('competences') : undefined}
          />
          <Tools
            tools={assistant.tools}
            onChoose={claims.includes('ASSISTANT:WRITE') ? () => open('tools') : undefined}
          />
          <ExportPanel
            assistant={assistant}
            hasConnectors={hasConnectors}
            onChoose={claims.includes('ASSISTANT:WRITE') ? () => open('edit') : undefined}
            onChanged={load}
          />
          <section className="section" aria-labelledby="contexte">
            <h2 id="contexte">Son contexte</h2>
            <InheritedContext space={workspace} context={context} />
          </section>
        </div>
      </div>
    </PageCard>
  )
}

type CompetencesProps = { competences: CompetenceCard[]; onChoose: (() => void) | undefined }

function Competences({ competences, onChoose }: CompetencesProps) {
  return (
    <section aria-labelledby="competences">
      <h2 id="competences">Ses compétences</h2>
      {competences.length === 0 && <p>Aucune pour l’instant. Il en faut une pour utiliser l’assistant.</p>}
      <ul className="competence-links">
        {competences.map(({ id, name, description, complete }) => (
          <li key={id}>
            <Link to={competenceAddress(id)}>{name}</Link>
            {!complete && <span className="badge">{TO_COMPLETE}</span>}
            <span className="hint block">{description}</span>
          </li>
        ))}
      </ul>
      {onChoose && (
        <button type="button" className="link-button" onClick={onChoose}>
          Ajouter ou retirer des compétences
        </button>
      )}
    </section>
  )
}

/** Ce que tout membre qui peut consulter l'assistant voit de ses outils. */
function Tools({ tools, onChoose }: { tools: AssistantTool[]; onChoose: (() => void) | undefined }) {
  return (
    <section className="section" aria-labelledby="outils">
      <h2 id="outils">Ses outils</h2>
      {tools.length === 0 && <p>Aucun. Avec un outil, il peut utiliser une application, comme vos mails ou Notion.</p>}
      <ul className="tools">
        {tools.map(({ tool, name, icon, mode, available, reason, onlyWith }) => (
          <li key={tool}>
            <p className="with-icon">
              <AiIcon app={name} icon={icon} />
              <span>
                <strong>{name}</strong>
                <span className="hint block">{mode === 'read' ? 'Consulte seulement' : 'Consulte, et modifie avec l’accord de la personne'}</span>
              </span>
            </p>
            {!available && <p className="notice notice-warning">Indisponible : il n’est plus actif dans votre organisation.</p>}
            {available && reason && (
              <p className="notice notice-warning">Inutilisable avec cette IA. {explainIncompatibility(reason, onlyWith)}</p>
            )}
          </li>
        ))}
      </ul>
      {onChoose && (
        <button type="button" className="link-button" onClick={onChoose}>
          Ajouter ou retirer des outils
        </button>
      )}
    </section>
  )
}

const noPath: Space[] = []

/** De l'espace de premier niveau à celui de l'assistant, pour trouver son dossier. Vide tant qu'il est inconnu. */
function useSpacePath(id: string) {
  const enabled = useUser().claims.includes('WORKSPACE:READ') && canUseFolders()
  const [path, setPath] = useState(noPath)
  useEffect(() => {
    if (!enabled) return
    let left = false
    void ask<{ workspaces: Workspace[] }>('GET', '/api/workspaces').then((answer) => {
      if (!left && answer.result === 'ok') setPath(pathTo(buildTree(answer.data.workspaces), id))
    })
    return () => {
      left = true
    }
  }, [enabled, id])
  return path
}

function useHasConnectors() {
  const [found, setFound] = useState<boolean>()
  useEffect(() => {
    let left = false
    void ask<{ connectors: ConnectorChoice[] }>('GET', '/api/connectors/choices').then((answer) => {
      if (!left && answer.result === 'ok') setFound(answer.data.connectors.length > 0)
    })
    return () => {
      left = true
    }
  }, [])
  return found
}
