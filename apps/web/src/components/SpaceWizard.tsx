import { useState } from 'react'
import {
  CONTRADICTION,
  MAX_ANSWER,
  MAX_INSTRUCTIONS,
  mayContradict,
  noAnswers,
  questions,
  type Answers,
  type ContextInput,
  type Inherited,
  type Question,
  type SpaceContext,
} from '../context.ts'
import { Examples } from './Examples.tsx'
import { checkIdentity, IdentityFields, NAME_TAKEN, type Identity, type IdentityErrors } from './IdentityFields.tsx'
import { Panel } from './Panel.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'
import { TextArea } from './TextArea.tsx'

const steps = { identity: 'L’espace', questions: 'Les questions', instructions: 'Les instructions' }
type Step = keyof typeof steps

type SpaceWizardProps = {
  title: string
  main?: boolean
  submitLabel: string
  inherited: Inherited
  /** Contexte à modifier. Absent pour une création. */
  current?: SpaceContext
  /** Nom et apparence proposés. Absents quand seul le contexte change. */
  identity?: Identity
  isTaken?: (name: string) => boolean
  /** Texte généré, ou message de refus. */
  generate: (answers: Answers) => Promise<string | Notice>
  onSubmit: (context: ContextInput, identity: Identity | undefined) => Promise<Notice | 'name_taken' | undefined>
  onCancel: () => void
}

/** Parcours en étapes. Rien n'est enregistré avant la dernière, et revenir en arrière garde la saisie. */
export function SpaceWizard(props: SpaceWizardProps) {
  const { title, inherited, current } = props
  const path: Step[] = props.identity ? ['identity', 'questions', 'instructions'] : ['questions', 'instructions']
  const [step, setStep] = useState(path[0]!)
  const [identity, setIdentity] = useState(props.identity)
  const [identityErrors, setIdentityErrors] = useState<IdentityErrors>()
  const [answers, setAnswers] = useState(current?.answers ?? noAnswers)
  const [answerErrors, setAnswerErrors] = useState<Partial<Answers>>({})
  const [generated, setGenerated] = useState('')
  // Texte corrigé à la main, et le texte généré qui lui a servi de base.
  const [corrected, setCorrected] = useState(() =>
    current && current.correctedFrom !== null ? { text: current.instructions, from: current.correctedFrom } : undefined,
  )
  const [textError, setTextError] = useState<string>()

  async function leaveIdentity() {
    if (!identity) return undefined
    const errors = checkIdentity(identity) ?? (props.isTaken?.(identity.name) ? { name: NAME_TAKEN } : undefined)
    setIdentityErrors(errors)
    if (!errors) setStep('questions')
    return undefined
  }

  async function leaveQuestions() {
    const errors: Partial<Answers> = {}
    for (const { name } of questions) {
      const { length } = answers[name].trim()
      if (length > MAX_ANSWER) errors[name] = `Votre réponse compte ${length} caractères, pour ${MAX_ANSWER} au maximum.`
      else if (length === 0 && inherited[name].length === 0) errors[name] = 'Répondez à cette question pour continuer.'
    }
    setAnswerErrors(errors)
    if (Object.keys(errors).length > 0) return undefined
    const text = await props.generate(answers)
    if (typeof text !== 'string') return text
    setGenerated(text)
    setTextError(undefined)
    setStep('instructions')
    return undefined
  }

  async function finish() {
    const text = corrected?.text.trim()
    const error =
      text === ''
        ? 'Écrivez des instructions, ou générez le texte à nouveau.'
        : text && text.length > MAX_INSTRUCTIONS
          ? `Le texte compte ${text.length} caractères, pour ${MAX_INSTRUCTIONS} au maximum.`
          : undefined
    setTextError(error)
    if (error) return undefined
    const result = await props.onSubmit({ answers, instructions: text ?? null }, identity)
    if (result !== 'name_taken') return result
    setIdentityErrors({ name: NAME_TAKEN })
    setStep('identity')
    return undefined
  }

  function pick(question: Question, example: string) {
    const answer = answers[question].trim()
    setAnswers({ ...answers, [question]: answer ? `${answer}\n${example}` : example })
  }

  const previous = path[path.indexOf(step) - 1]
  return (
    // La clé replace le curseur au début de chaque étape.
    <Panel
      key={step}
      title={title}
      main={props.main}
      onCancel={props.onCancel}
      onBack={previous && (() => setStep(previous))}
    >
      <ol className="steps" aria-label="Étapes">
        {path.map((name, index) => (
          <li key={name} aria-current={name === step ? 'step' : undefined}>
            {index + 1}. {steps[name]}
          </li>
        ))}
      </ol>

      {step === 'identity' && identity && (
        <SubmitForm submitLabel="Continuer" sendingLabel="Un instant…" onSubmit={leaveIdentity}>
          <IdentityFields value={identity} errors={identityErrors} onChange={setIdentity} />
        </SubmitForm>
      )}

      {step === 'questions' && (
        <SubmitForm submitLabel="Continuer" sendingLabel="Un instant…" onSubmit={leaveQuestions}>
          <p>Vos réponses donnent le contexte de cet espace. Chaque assistant créé ici en héritera.</p>
          {questions.map(({ name, label, hint, examples }, index) => (
            <div key={name} className="field">
              <TextArea
                label={label}
                hint={
                  inherited[name].length > 0
                    ? `Facultatif : ajoutez ce qui est propre à cet espace, en ${MAX_ANSWER} caractères au maximum.`
                    : `${hint} ${MAX_ANSWER} caractères au maximum.`
                }
                rows={3}
                value={answers[name]}
                onChange={(value) => setAnswers({ ...answers, [name]: value })}
                error={answerErrors[name]}
              >
                {inherited[name].length > 0 && (
                  <ul className="inherited" aria-label="Réponses héritées">
                    {inherited[name].map((parent) => (
                      <li key={parent.id}>
                        <span className="hint">Hérité de « {parent.name} »</span>
                        {parent.answer}
                      </li>
                    ))}
                  </ul>
                )}
              </TextArea>
              <Examples label={`Exemples pour la question ${index + 1}`} values={examples} onPick={(example) => pick(name, example)} />
            </div>
          ))}
        </SubmitForm>
      )}

      {step === 'instructions' && (
        <SubmitForm submitLabel={props.submitLabel} sendingLabel="Enregistrement…" onSubmit={finish}>
          {mayContradict(inherited, answers) && (
            <p className="notice notice-warning" tabIndex={-1}>
              {CONTRADICTION}
            </p>
          )}
          {corrected && corrected.from !== generated && (
            <p className="notice notice-warning" tabIndex={-1}>
              Les réponses ont changé depuis vos corrections. Votre texte est conservé tel quel.
            </p>
          )}
          <TextArea
            label="Instructions pour vos assistants"
            hint={`Relisez et corrigez si besoin, en ${MAX_INSTRUCTIONS.toLocaleString('fr')} caractères au maximum. Vos corrections ne valent que pour cet espace : ses sous-espaces héritent de vos réponses.`}
            rows={12}
            value={corrected?.text ?? generated}
            onChange={(text) =>
              setCorrected(text === generated ? undefined : { text, from: corrected?.from ?? generated })
            }
            error={textError}
          />
          {corrected && (
            <div>
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setCorrected(undefined)
                  setTextError(undefined)
                }}
              >
                Générer le texte à nouveau
              </button>
              <p className="hint">Vos corrections seront perdues.</p>
            </div>
          )}
        </SubmitForm>
      )}
    </Panel>
  )
}
