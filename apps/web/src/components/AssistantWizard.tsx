import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router'
import { ask, failureText, UNAVAILABLE, type ApiResult } from '../api.ts'
import {
  INSTALLED,
  MAX_DESCRIPTION,
  MAX_MISSION,
  MAX_NAME,
  missionQuestions,
  noMissionAnswers,
  type Assistant,
  type AssistantInput,
  type ConnectorChoice,
  type ConnectorStatus,
  type MissionAnswers,
  type MissionQuestion,
} from '../assistants.ts'
import { isAdmin } from '../claims.ts'
import { useUser } from '../session.tsx'
import { AiIcon } from './AiIcon.tsx'
import { Examples } from './Examples.tsx'
import { Field } from './Field.tsx'
import { checkText, GeneratedText, type Corrected } from './GeneratedText.tsx'
import { Panel } from './Panel.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'
import { TextArea } from './TextArea.tsx'

const steps = { identity: 'L’assistant', questions: 'Les questions', mission: 'La mission' }
type Step = keyof typeof steps
const path = Object.keys(steps) as Step[]

const NAME_TAKEN = 'Un assistant de cet espace porte déjà ce nom.'

type AssistantWizardProps = {
  title: string
  submitLabel: string
  /** Espace de l'assistant, dont il reçoit le contexte. */
  space: { id: string; name: string }
  context: { text: string; complete: boolean }
  /** Assistant à modifier. Absent pour une création. */
  current?: Assistant
  /** Renvoie le résultat d'un refus, ou rien si l'action est terminée. */
  onSubmit: (input: AssistantInput) => Promise<Exclude<ApiResult, 'ok'> | undefined>
  onCancel: () => void
}

/** Parcours en étapes. Rien n'est enregistré avant la dernière, et revenir en arrière garde la saisie. */
export function AssistantWizard({ title, submitLabel, space, context, current, onSubmit, onCancel }: AssistantWizardProps) {
  const [step, setStep] = useState<Step>('identity')
  const [name, setName] = useState(current?.name ?? '')
  const [description, setDescription] = useState(current?.description ?? '')
  const [connectorId, setConnectorId] = useState(current?.connector?.id ?? null)
  const [errors, setErrors] = useState<{ name?: string; description?: string }>({})
  const [answers, setAnswers] = useState(current?.answers ?? noMissionAnswers)
  const [answerErrors, setAnswerErrors] = useState<Partial<MissionAnswers>>({})
  const [generated, setGenerated] = useState('')
  const [corrected, setCorrected] = useState<Corrected | undefined>(() =>
    current && current.correctedFrom !== null ? { text: current.mission, from: current.correctedFrom } : undefined,
  )
  const [textError, setTextError] = useState<string>()

  async function leaveIdentity() {
    const found = {
      ...problemOf('name', name, MAX_NAME, 'Donnez un nom à l’assistant.'),
      ...problemOf('description', description, MAX_DESCRIPTION, 'Décrivez l’assistant en une phrase.'),
    }
    setErrors(found)
    if (Object.keys(found).length === 0) setStep('questions')
    return undefined
  }

  async function leaveQuestions(): Promise<Notice | undefined> {
    const found: Partial<MissionAnswers> = {}
    for (const { name: question, max } of missionQuestions) {
      const { length } = answers[question].trim()
      if (length === 0) found[question] = 'Répondez à cette question pour continuer.'
      else if (length > max) found[question] = `Votre réponse compte ${length} caractères, pour ${max} au maximum.`
    }
    setAnswerErrors(found)
    if (Object.keys(found).length > 0) return undefined
    const answer = await ask<{ mission: string }>('POST', '/api/assistants/mission', { answers })
    if (answer.result !== 'ok') return { ok: false, text: explainAssistant(answer.result) }
    setGenerated(answer.data.mission)
    setTextError(undefined)
    setStep('mission')
    return undefined
  }

  async function finish(): Promise<Notice | undefined> {
    const text = corrected?.text.trim()
    const error = checkText(text, MAX_MISSION)
    setTextError(error)
    if (error) return undefined
    const input = { name: name.trim(), description: description.trim(), connectorId, answers, mission: text ?? null }
    const refused = await onSubmit(input)
    if (!refused) return undefined
    if (refused !== 'name_taken') return { ok: false, text: explainAssistant(refused) }
    setErrors({ name: NAME_TAKEN })
    setStep('identity')
    return undefined
  }

  function pick(question: MissionQuestion, example: string) {
    const answer = answers[question].trim()
    setAnswers({ ...answers, [question]: answer ? `${answer}\n${example}` : example })
  }

  const previous = path[path.indexOf(step) - 1]
  return (
    // La clé replace le curseur au début de chaque étape.
    <Panel key={step} title={title} onCancel={onCancel} onBack={previous && (() => setStep(previous))}>
      <ol className="steps" aria-label="Étapes">
        {path.map((key, index) => (
          <li key={key} aria-current={key === step ? 'step' : undefined}>
            {index + 1}. {steps[key]}
          </li>
        ))}
      </ol>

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
          <ConnectorSelect value={connectorId} onChange={setConnectorId} />
          <InheritedContext space={space} context={context} />
        </SubmitForm>
      )}

      {step === 'questions' && (
        <SubmitForm submitLabel="Continuer" sendingLabel="Un instant…" onSubmit={leaveQuestions}>
          <p>Vos réponses donnent sa mission à l’assistant. Vous pourrez la relire et la corriger ensuite.</p>
          {missionQuestions.map(({ name: question, label, hint, max, examples }, index) => (
            <div key={question} className="field">
              <TextArea
                label={label}
                hint={`${hint} ${max.toLocaleString('fr')} caractères au maximum.`}
                rows={3}
                value={answers[question]}
                onChange={(value) => setAnswers({ ...answers, [question]: value })}
                error={answerErrors[question]}
              />
              <Examples
                label={`Exemples pour la question ${index + 1}`}
                values={examples}
                onPick={(example) => pick(question, example)}
              />
            </div>
          ))}
        </SubmitForm>
      )}

      {step === 'mission' && (
        <SubmitForm submitLabel={submitLabel} sendingLabel="Enregistrement…" onSubmit={finish}>
          <GeneratedText
            label="Mission de l’assistant"
            hint={`Relisez et corrigez si besoin, en ${MAX_MISSION.toLocaleString('fr')} caractères au maximum.`}
            generated={generated}
            corrected={corrected}
            error={textError}
            onChange={(next) => {
              setCorrected(next)
              if (!next) setTextError(undefined)
            }}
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

type ConnectorSelectProps = { value: string | null; onChange: (id: string | null) => void }

function ConnectorSelect({ value, onChange }: ConnectorSelectProps) {
  const id = useId()
  const [choices, setChoices] = useState<ConnectorChoice[] | 'failed'>()
  useEffect(() => {
    let left = false
    void ask<{ connectors: ConnectorChoice[] }>('GET', '/api/connectors/choices').then((answer) => {
      if (!left) setChoices(answer.result === 'ok' ? answer.data.connectors : 'failed')
    })
    return () => {
      left = true
    }
  }, [])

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
    case 'missing_answer':
      return 'Une question n’a pas de réponse. Revenez aux questions pour la compléter.'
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
