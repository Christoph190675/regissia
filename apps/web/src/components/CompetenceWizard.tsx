import { useState, type ReactNode } from 'react'
import { ask, type ApiResult } from '../api.ts'
import {
  COMPETENCE_NAME_TAKEN,
  competenceQuestions,
  explainCompetence,
  MAX_COMPETENCE_NAME,
  noTexts,
  type CompetenceField,
  type CompetenceTexts,
} from '../competences.ts'
import { Examples } from './Examples.tsx'
import { Field } from './Field.tsx'
import { Panel } from './Panel.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'
import { TextArea } from './TextArea.tsx'

type CompetenceWizardProps = {
  title: string
  submitLabel: string
  /** Quand aucun autre titre n'est affiché au-dessus. */
  main?: boolean
  /** Compétence à modifier. Absente pour une création. */
  current?: CompetenceTexts
  /** À savoir avant d'enregistrer. */
  warning?: ReactNode
  /** Renvoie le résultat d'un refus, ou rien si l'action est terminée. */
  onSubmit: (texts: CompetenceTexts) => Promise<Exclude<ApiResult, 'ok'> | undefined>
  onCancel: () => void
}

/** Les six textes, puis leur relecture. Rien n'est enregistré avant la fin, et revenir en arrière garde la saisie. */
export function CompetenceWizard({ title, submitLabel, main, current, warning, onSubmit, onCancel }: CompetenceWizardProps) {
  const [texts, setTexts] = useState<CompetenceTexts>(current ?? noTexts)
  const [errors, setErrors] = useState<Partial<CompetenceTexts>>({})
  /** Texte à relire, reçu du backend. Absent pendant la saisie. */
  const [preview, setPreview] = useState<string>()

  const trimmed = () =>
    Object.fromEntries(Object.entries(texts).map(([field, text]) => [field, text.trim()])) as CompetenceTexts

  async function review(): Promise<Notice | undefined> {
    const ready = trimmed()
    const found = {
      ...problemOf('name', ready.name, MAX_COMPETENCE_NAME, 'Donnez un nom à la compétence.'),
      ...Object.assign(
        {},
        ...competenceQuestions.map(({ name, max }) =>
          problemOf(name, ready[name], max, 'Remplissez cette rubrique pour continuer.'),
        ),
      ),
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return undefined
    const answer = await ask<{ text: string }>('POST', '/api/competences/preview', ready)
    if (answer.result !== 'ok') return { ok: false, text: explainCompetence(answer.result) }
    setPreview(answer.data.text)
    return undefined
  }

  async function finish(): Promise<Notice | undefined> {
    const refused = await onSubmit(trimmed())
    if (!refused) return undefined
    if (refused !== 'name_taken') return { ok: false, text: explainCompetence(refused) }
    setErrors({ name: COMPETENCE_NAME_TAKEN })
    setPreview(undefined)
    return undefined
  }

  const change = (field: CompetenceField, text: string) => setTexts({ ...texts, [field]: text })
  function pick(field: CompetenceField, example: string) {
    const text = texts[field].trim()
    change(field, text ? `${text}\n${example}` : example)
  }

  const reviewing = preview !== undefined
  return (
    // La clé replace le curseur au début de chaque étape.
    <Panel
      key={String(reviewing)}
      title={title}
      main={main}
      onCancel={onCancel}
      onBack={reviewing ? () => setPreview(undefined) : undefined}
    >
      <ol className="steps" aria-label="Étapes de la compétence">
        <li aria-current={reviewing ? undefined : 'step'}>1. La compétence</li>
        <li aria-current={reviewing ? 'step' : undefined}>2. La relecture</li>
      </ol>
      {reviewing ? (
        <SubmitForm submitLabel={submitLabel} sendingLabel="Enregistrement…" onSubmit={finish}>
          <p tabIndex={-1}>Voici la compétence, telle que l’IA la recevra. Pour la corriger, choisissez « Retour ».</p>
          <p className="instructions-text">{preview}</p>
          {warning}
        </SubmitForm>
      ) : (
        <SubmitForm submitLabel="Continuer" sendingLabel="Un instant…" onSubmit={review}>
          <Field
            label="Nom de la compétence"
            hint={`${MAX_COMPETENCE_NAME} caractères au maximum.`}
            value={texts.name}
            onChange={(event) => change('name', event.target.value)}
            error={errors.name}
          />
          {competenceQuestions.map(({ name, title: section, label, hint, max, rows, examples }) => (
            <div key={name} className="field">
              <TextArea
                label={label}
                hint={`${hint} ${max.toLocaleString('fr')} caractères au maximum.`}
                rows={rows}
                value={texts[name]}
                onChange={(value) => change(name, value)}
                error={errors[name]}
              />
              <Examples label={`Exemples : ${section}`} values={examples} onPick={(example) => pick(name, example)} />
            </div>
          ))}
        </SubmitForm>
      )}
    </Panel>
  )
}

function problemOf(field: CompetenceField, { length }: string, max: number, missing: string): Partial<CompetenceTexts> {
  if (length === 0) return { [field]: missing }
  return length > max ? { [field]: `${length} caractères, pour ${max} au maximum.` } : {}
}
