import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router'
import { ask, failureText, UNAVAILABLE, type ApiResult } from '../api.ts'
import {
  INSTALLED,
  MAX_DESCRIPTION,
  MAX_NAME,
  type Assistant,
  type AssistantInput,
  type ConnectorChoice,
  type ConnectorStatus,
} from '../assistants.ts'
import { isAdmin } from '../claims.ts'
import { MAX_COMPETENCES, type CompetenceTexts, type ListedCompetence } from '../competences.ts'
import { useListing } from '../listing.ts'
import { useUser } from '../session.tsx'
import { useToolAccounts, type Tool, type ToolSetting } from '../tools.ts'
import { AiIcon } from './AiIcon.tsx'
import { CompetencePicker } from './CompetencePicker.tsx'
import { CompetenceWizard } from './CompetenceWizard.tsx'
import { Field } from './Field.tsx'
import { Panel } from './Panel.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'
import { ToolPicker, ToolWarning } from './ToolPicker.tsx'

const steps = { identity: 'L’assistant', competences: 'Ses compétences', tools: 'Ses outils' }
export type Step = keyof typeof steps

const NAME_TAKEN = 'Un assistant de cet espace porte déjà ce nom.'

type AssistantWizardProps = {
  title: string
  /** Quand aucun autre titre n'est affiché au-dessus. */
  main?: boolean
  submitLabel: string
  /** Espace de l'assistant, dont il reçoit le contexte. */
  space: { id: string; name: string }
  context: { text: string; complete: boolean }
  /** Assistant à modifier. Absent pour une création. */
  current?: Assistant
  /** Seule étape à montrer. Absente : toutes. */
  only?: Step
  /** Renvoie le résultat d'un refus, ou rien si l'action est terminée. */
  onSubmit: (input: AssistantInput) => Promise<Exclude<ApiResult, 'ok'> | undefined>
  onCancel: () => void
}

/** Parcours en étapes. Rien n'est enregistré avant la dernière, et revenir en arrière garde la saisie. */
export function AssistantWizard({ title, main, submitLabel, space, context, current, only, onSubmit, onCancel }: AssistantWizardProps) {
  const { claims } = useUser()
  const [step, setStep] = useState<Step>(only ?? 'identity')
  const path = only ? [only] : (Object.keys(steps) as Step[])
  const last = step === path.at(-1)
  const [name, setName] = useState(current?.name ?? '')
  const [description, setDescription] = useState(current?.description ?? '')
  const [connectorId, setConnectorId] = useState(current?.connector?.id ?? null)
  const [errors, setErrors] = useState<{ name?: string; description?: string }>({})
  const [competenceIds, setCompetenceIds] = useState(() => current?.competences.map(({ id }) => id) ?? [])
  const { data, failed, load } = useListing<{ competences: ListedCompetence[] }>('/api/competences')
  const [tools, setTools] = useState<ToolSetting[]>(() => current?.tools.map(({ tool, mode }) => ({ tool, mode })) ?? [])
  const catalog = useListing<{ tools: Tool[] }>('/api/tools')
  const activeTools = catalog.data?.tools.filter(({ active }) => active)
  const { accounts } = useToolAccounts()
  const choices = useConnectorChoices()
  const connector = choices === 'failed' ? undefined : choices?.find(({ id }) => id === connectorId)
  /** Création d'une compétence, à la place du parcours, dont la saisie est gardée. */
  const [creating, setCreating] = useState(false)

  async function leaveIdentity() {
    const found = {
      ...problemOf('name', name, MAX_NAME, 'Donnez un nom à l’assistant.'),
      ...problemOf('description', description, MAX_DESCRIPTION, 'Décrivez l’assistant en une phrase.'),
    }
    setErrors(found)
    if (Object.keys(found).length === 0) setStep('competences')
    return undefined
  }

  async function leaveCompetences() {
    setStep('tools')
    return undefined
  }

  async function finish(): Promise<Notice | undefined> {
    const refused = await onSubmit({ name: name.trim(), description: description.trim(), connectorId, competenceIds, tools })
    if (!refused) return undefined
    if (refused === 'name_taken') {
      setErrors({ name: NAME_TAKEN })
      setStep('identity')
      return undefined
    }
    if (refused === 'unknown_competence') {
      const latest = await load()
      if (latest) setCompetenceIds(competenceIds.filter((id) => latest.competences.some((one) => one.id === id)))
      if (!only) setStep('competences')
    }
    if (refused === 'unknown_tool') await catalog.load()
    return { ok: false, text: explainAssistant(refused) }
  }

  async function addCompetence(texts: CompetenceTexts) {
    const answer = await ask<{ id: string }>('POST', '/api/competences', texts)
    if (answer.result !== 'ok') return answer.result
    await load()
    // Au-delà du maximum, elle rejoint la liste sans être cochée.
    setCompetenceIds((ids) => (ids.length < MAX_COMPETENCES ? [...ids, answer.data.id] : ids))
    setCreating(false)
    return undefined
  }

  if (creating) {
    return (
      <CompetenceWizard
        title="Nouvelle compétence"
        submitLabel="Créer la compétence"
        onSubmit={addCompetence}
        onCancel={() => setCreating(false)}
      />
    )
  }

  const previous = path[path.indexOf(step) - 1]
  return (
    // La clé replace le curseur au début de chaque étape.
    <Panel key={step} title={title} main={main} onCancel={onCancel} onBack={previous && (() => setStep(previous))}>
      {!only && (
        <ol className="steps" aria-label="Étapes">
          {path.map((key, index) => (
            <li key={key} aria-current={key === step ? 'step' : undefined}>
              {index + 1}. {steps[key]}
            </li>
          ))}
        </ol>
      )}

      {step === 'identity' && (
        <SubmitForm submitLabel="Continuer" sendingLabel="Un instant…" onSubmit={leaveIdentity}>
          <Field
            label="Nom de l’assistant"
            hint={`${MAX_NAME} caractères au maximum.`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
          />
          <Field
            label="Description"
            hint={`À quoi il sert, en une phrase de ${MAX_DESCRIPTION} caractères au maximum. Les IA la lisent pour savoir quand l’utiliser.`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            error={errors.description}
          />
          <ConnectorSelect choices={choices} value={connectorId} onChange={setConnectorId} />
          <ToolWarning tools={activeTools ?? []} connector={connector} chosen={tools} onChange={setTools} />
          <InheritedContext space={space} context={context} />
        </SubmitForm>
      )}

      {step === 'competences' && (
        <SubmitForm
          submitLabel={last ? submitLabel : 'Continuer'}
          sendingLabel={last ? 'Enregistrement…' : 'Un instant…'}
          onSubmit={last ? finish : leaveCompetences}
        >
          <CompetencePicker
            competences={data?.competences}
            failed={failed}
            chosen={competenceIds}
            onChange={setCompetenceIds}
            onCreate={claims.includes('ASSISTANT:CREATE') ? () => setCreating(true) : undefined}
          />
        </SubmitForm>
      )}

      {step === 'tools' && (
        <SubmitForm submitLabel={submitLabel} sendingLabel="Enregistrement…" onSubmit={finish}>
          <ToolPicker
            tools={activeTools}
            failed={catalog.failed}
            current={current?.tools ?? []}
            connector={connector}
            accounts={Array.isArray(accounts) ? accounts : []}
            chosen={tools}
            onChange={setTools}
          />
        </SubmitForm>
      )}
    </Panel>
  )
}

function problemOf(field: 'name' | 'description', value: string, max: number, missing: string) {
  const { length } = value.trim()
  if (length === 0) return { [field]: missing }
  return length > max ? { [field]: `${length} caractères, pour ${max} au maximum.` } : {}
}

const choiceProblems: Record<ConnectorStatus, string> = {
  connected: '',
  to_check: ' : à vérifier',
  key_to_renew: ' : clé à ressaisir',
  unsupported: ' : plus pris en charge',
}

type Choices = ConnectorChoice[] | 'failed' | undefined

function useConnectorChoices(): Choices {
  const [choices, setChoices] = useState<Choices>()
  useEffect(() => {
    let left = false
    void ask<{ connectors: ConnectorChoice[] }>('GET', '/api/connectors/choices').then((answer) => {
      if (!left) setChoices(answer.result === 'ok' ? answer.data.connectors : 'failed')
    })
    return () => {
      left = true
    }
  }, [])
  return choices
}

type ConnectorSelectProps = { choices: Choices; value: string | null; onChange: (id: string | null) => void }

function ConnectorSelect({ choices, value, onChange }: ConnectorSelectProps) {
  const id = useId()
  if (!choices) return <p role="status">Chargement des connecteurs…</p>
  if (choices === 'failed') return <p role="alert">{UNAVAILABLE}</p>
  if (choices.length === 0) return <NoConnector />
  const chosen = choices.find((choice) => choice.id === value)
  return (
    <div className="field">
      <label htmlFor={id}>Connecteur (facultatif)</label>
      <div className="with-icon">
        {/* Une liste déroulante ne peut pas contenir d'image : l'icône de l'IA choisie est à côté. */}
        {chosen && <AiIcon {...chosen} />}
        <select
          id={id}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
          aria-describedby={`${id}-aide`}
        >
          <option value="">Aucun pour l’instant</option>
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.name} ({choice.app}, {choice.modelLabel}){choice.installed && `, ${INSTALLED.toLowerCase()}`}
              {choiceProblems[choice.status]}
            </option>
          ))}
        </select>
      </div>
      <p id={`${id}-aide`} className="hint">
        L’IA qui fera le travail quand vous lancerez l’assistant depuis Regissia.
      </p>
    </div>
  )
}

/** L'organisation n'a aucun connecteur : ce n'est pas bloquant. */
export function NoConnector() {
  const admin = isAdmin(useUser())
  return (
    <p className="hint">
      Votre organisation n’a pas encore de connecteur vers une IA.{' '}
      {admin ? (
        <>
          Vous pouvez en ajouter un sur la page <Link to="/connecteurs">Connecteurs</Link>.
        </>
      ) : (
        'Un administrateur peut en ajouter un.'
      )}{' '}
      Sans connecteur, un assistant peut être créé et téléchargé.
    </p>
  )
}

type InheritedContextProps = Pick<AssistantWizardProps, 'space' | 'context'>

export function InheritedContext({ space, context }: InheritedContextProps) {
  return (
    <div>
      {context.text && (
        <details className="long-text">
          <summary>Contexte reçu de « {space.name} »</summary>
          <p>{context.text}</p>
        </details>
      )}
      {!context.complete && (
        <p className="notice notice-warning">
          L’espace « {space.name} » n’a pas de contexte complet. L’assistant peut être créé quand même.{' '}
          <Link to={`/espaces/${space.id}`}>Compléter le contexte de l’espace</Link>
        </p>
      )}
    </div>
  )
}

export function explainAssistant(result: ApiResult): string {
  switch (result) {
    case 'name_taken':
      return NAME_TAKEN
    case 'too_many_assistants':
      return 'Cet espace a atteint la limite de 100 assistants.'
    case 'unknown_competence':
      return 'Une compétence choisie vient d’être supprimée. Elle est retirée de votre choix : vérifiez-le, puis enregistrez.'
    case 'unknown_tool':
      return 'Un outil choisi vient d’être désactivé. Vérifiez votre choix, puis enregistrez.'
    case 'no_competence':
      return 'Donnez d’abord une compétence à cet assistant.'
    case 'not_found':
      return 'Cet assistant, son espace ou son connecteur n’existe plus. Rechargez la page.'
    case 'no_connector':
      return 'Choisissez d’abord un connecteur pour cet assistant.'
    case 'not_needed':
      return 'Cet assistant n’a plus besoin d’être envoyé. Rechargez la page.'
    case 'not_uploaded':
    case 'outdated':
      return 'L’assistant a changé depuis son dernier envoi. Envoyez-le, puis lancez-le.'
    case 'upload_running':
      return 'Un envoi de cet assistant est déjà en cours.'
    case 'too_many_runs':
      return 'Votre organisation a déjà 5 travaux en cours. Attendez que l’un d’eux se termine.'
    case 'too_large':
      return 'Un fichier dépasse 10 Mo.'
    case 'still_running':
      return 'Ce travail est encore en cours.'
    default:
      return failureText(result)
  }
}
