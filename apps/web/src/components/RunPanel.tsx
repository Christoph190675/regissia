import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { ask, download, send, UNAVAILABLE } from '../api.ts'
import { POLL, runStatusLabels, type Assistant, type RunStatus } from '../assistants.ts'
import { useUser } from '../session.tsx'
import { AiIcon } from './AiIcon.tsx'
import { explainAssistant } from './AssistantWizard.tsx'
import { isUsable } from './ExportPanel.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'
import { TextArea } from './TextArea.tsx'

const MAX_REQUEST = 10_000
const MAX_FILES = 5
const MAX_FILE_SIZE = 10 * 1_024 * 1_024

type RunFile = { id: string; kind: 'input' | 'output'; name: string; size: number }
export type Run = {
  id: string
  author: string | null
  /** Lancé par la personne connectée. */
  mine: boolean
  connectorName: string
  /** IA et société au moment du lancement, même si elles ne sont plus proposées. */
  app: string
  company: string
  icon: string | null
  modelLabel: string
  request: string
  status: RunStatus
  failure: string | null
  answer: string | null
  filesSkipped: number
  createdAt: string
  finishedAt: string | null
  files: RunFile[]
}

type RunPanelProps = {
  assistant: Assistant
  /** Un travail terminé peut changer l'état de l'envoi ou du connecteur. */
  onFinished: () => Promise<unknown>
}

/** Demande à confier à l'assistant, et résultats de ses travaux. */
export function RunPanel({ assistant, onFinished }: RunPanelProps) {
  const { claims } = useUser()
  const { runs, failed, load } = useRuns(assistant.id, onFinished)
  const running = runs?.some(({ status }) => status === 'running')
  const obstacle = obstacleTo(assistant)
  return (
    <>
      {claims.includes('ASSISTANT:EXPORT') && (
        <section aria-labelledby="lancer">
          <h2 id="lancer">Lancer l’assistant</h2>
          {obstacle ? <p>{obstacle}</p> : <LaunchForm assistant={assistant} onLaunched={load} />}
        </section>
      )}
      <section className="section" aria-labelledby="resultats">
        <h2 id="resultats">Résultats</h2>
        <p role="status">
          {running && 'L’IA travaille. Vous pouvez quitter cette page et revenir plus tard.'}
          {!runs && (failed ? UNAVAILABLE : 'Chargement…')}
          {runs?.length === 0 && 'Aucun résultat pour l’instant.'}
        </p>
        <ul className="runs">
          {runs?.map((run, index) => (
            <li key={run.id}>
              <RunDetails run={run} first={index === 0} onDeleted={load} />
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

/** Ce qu'il faut faire avant de pouvoir lancer l'assistant, ou rien s'il est prêt. */
function obstacleTo({ connector, upload }: Assistant): string | undefined {
  if (!connector) return 'Pour le lancer d’ici, choisissez d’abord un connecteur dans la partie « Son IA ».'
  if (connector.status === 'unsupported') return 'Pour le lancer d’ici, choisissez un autre connecteur dans la partie « Son IA ».'
  if (!isUsable(connector)) return 'Vous pourrez le lancer d’ici quand la clé de son connecteur aura été ressaisie.'
  if (upload.state === 'up_to_date' || upload.state === 'not_needed') return undefined
  return 'Envoyez d’abord cet assistant à son IA, avec le bouton de la partie « Son IA ».'
}

/** Travaux de l'assistant, relus tant que l'un d'eux est en cours. */
function useRuns(id: string, onFinished: () => Promise<unknown>) {
  const [runs, setRuns] = useState<Run[]>()
  const [failed, setFailed] = useState(false)
  const latest = useRef(0)
  const wasRunning = useRef(false)

  const load = useCallback(async () => {
    const current = ++latest.current
    const answer = await ask<{ runs: Run[] }>('GET', `/api/assistants/${id}/runs`)
    if (current !== latest.current) return
    setFailed(answer.result !== 'ok')
    if (answer.result !== 'ok') return
    setRuns(answer.data.runs)
    const running = answer.data.runs.some(({ status }) => status === 'running')
    if (wasRunning.current && !running) void onFinished()
    wasRunning.current = running
  }, [id, onFinished])

  useEffect(() => {
    void load()
    return () => void latest.current++
  }, [load])

  const running = runs?.some(({ status }) => status === 'running')
  useEffect(() => {
    if (!running) return
    const timer = setInterval(load, POLL)
    return () => clearInterval(timer)
  }, [running, load])

  return { runs, failed, load }
}

type LaunchFormProps = { assistant: Assistant; onLaunched: () => Promise<void> }

function LaunchForm({ assistant, onLaunched }: LaunchFormProps) {
  const id = useId()
  const [request, setRequest] = useState('')
  const [errors, setErrors] = useState<{ request?: string; files?: string }>({})
  const field = useRef<HTMLInputElement>(null)
  const { company, notice } = assistant.connector!

  async function submit(_data: FormData, form: HTMLFormElement): Promise<Notice | undefined> {
    const text = request.trim()
    const files = [...(field.current?.files ?? [])]
    const found = {
      ...(text === '' && { request: 'Écrivez votre demande.' }),
      ...(text.length > MAX_REQUEST && {
        request: `Votre demande compte ${text.length} caractères, pour ${MAX_REQUEST} au maximum.`,
      }),
      ...(files.length > MAX_FILES && { files: `Joignez ${MAX_FILES} fichiers au maximum.` }),
      ...(files.some(({ size }) => size > MAX_FILE_SIZE) && { files: 'Un fichier dépasse 10 Mo.' }),
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return undefined

    const body = new FormData()
    body.set('request', text)
    for (const file of files) body.append('files', file)
    const { result } = await ask('POST', `/api/assistants/${assistant.id}/runs`, body)
    await onLaunched()
    if (result !== 'ok') return { ok: false, text: explainAssistant(result) }
    setRequest('')
    form.reset()
    return undefined
  }

  return (
    <SubmitForm submitLabel="Lancer l’assistant" sendingLabel="Lancement…" onSubmit={submit}>
      <TextArea
        label="Votre demande"
        hint="Dites ce que vous attendez de lui cette fois-ci."
        rows={5}
        value={request}
        onChange={setRequest}
        error={errors.request}
      />
      <div className="field">
        <label htmlFor={id}>Fichiers à joindre (facultatif)</label>
        <input
          ref={field}
          id={id}
          type="file"
          multiple
          aria-describedby={errors.files ? `${id}-aide ${id}-erreur` : `${id}-aide`}
          aria-invalid={errors.files ? true : undefined}
        />
        <p id={`${id}-aide`} className="hint">
          L’IA n’a pas accès à votre ordinateur : joignez les fichiers dont elle a besoin, {MAX_FILES} au maximum, de
          10 Mo chacun. Ceux qu’elle produit seront à télécharger ici.
        </p>
        {errors.files && (
          <p id={`${id}-erreur`} className="error">
            {errors.files}
          </p>
        )}
      </div>
      {notice && <p className="notice notice-warning">{notice}</p>}
      {assistant.upload.state === 'not_needed' && (
        <p className="hint">
          Regissia transmet à {company}, à chaque lancement, le nom, la description, la mission et le contexte de
          l’espace, avec votre demande et ses fichiers.
        </p>
      )}
      <p className="hint">Chaque lancement est facturé à votre organisation par {company}.</p>
    </SubmitForm>
  )
}

type RunDetailsProps = { run: Run; first: boolean; onDeleted: () => Promise<void> }

function RunDetails({ run, first, onDeleted }: RunDetailsProps) {
  const { claims } = useUser()
  const [notice, setNotice] = useState<string>()
  const date = new Date(run.createdAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })
  const inputs = run.files.filter(({ kind }) => kind === 'input')
  const outputs = run.files.filter(({ kind }) => kind === 'output')
  const deletable = run.status !== 'running' && (run.mine || claims.includes('ASSISTANT:DELETE'))

  async function save(file: RunFile) {
    const result = await download(`/api/runs/${run.id}/files/${file.id}`, file.name)
    setNotice(result === 'ok' ? undefined : explainAssistant(result))
  }

  const renderFiles = (label: string, files: RunFile[]) =>
    files.length > 0 && (
      <ul className="files" aria-label={label}>
        {files.map((file) => (
          <li key={file.id}>
            <button type="button" className="link-button" onClick={() => void save(file)}>
              Télécharger {file.name}
            </button>{' '}
            <span className="hint">{formatSize(file.size)}</span>
          </li>
        ))}
      </ul>
    )

  return (
    <details open={first || undefined}>
      <summary>
        <span className={`run-status run-${run.status}`}>{runStatusLabels[run.status]}</span> {date}
        <span className="run-request">{run.request}</span>
      </summary>
      {run.answer && <p className="run-answer">{run.answer}</p>}
      {run.status === 'failed' && <p className="notice notice-error">{explainFailure(run)}</p>}
      {run.status === 'done' && !run.answer && outputs.length === 0 && <p>L’IA a terminé sans rien répondre.</p>}
      {renderFiles('Fichiers produits', outputs)}
      {run.filesSkipped > 0 && (
        <p className="notice notice-warning">
          {run.filesSkipped === 1 ? 'Un fichier produit n’a pas été gardé' : `${run.filesSkipped} fichiers produits n’ont pas été gardés`}{' '}
          : un résultat est limité à 20 fichiers et 50 Mo.
        </p>
      )}
      {inputs.length > 0 && <h3>Fichiers joints</h3>}
      {renderFiles('Fichiers joints', inputs)}
      <p className="hint with-icon">
        <AiIcon {...run} />
        <span>
          {run.author && `Lancé par ${run.author}, avec `}
          {!run.author && 'Lancé avec '}
          {run.connectorName} ({run.app}, {run.modelLabel}).
        </span>
      </p>
      {notice && (
        <p className="notice notice-error" role="alert">
          {notice}
        </p>
      )}
      {deletable && <DeleteRun run={run} onDeleted={onDeleted} />}
    </details>
  )
}

function DeleteRun({ run, onDeleted }: { run: Run; onDeleted: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button type="button" className="link-button" onClick={() => setAsking(true)}>
        Effacer ce résultat
      </button>
    )
  }

  async function submit(): Promise<Notice | undefined> {
    const result = await send('DELETE', `/api/runs/${run.id}`)
    if (result !== 'ok' && result !== 'not_found') return { ok: false, text: explainAssistant(result) }
    // La liste se referme sur le titre : le clavier ne reste pas sur un bouton disparu.
    document.querySelector<HTMLElement>('h1')?.focus()
    await onDeleted()
    return undefined
  }

  return (
    <>
      <SubmitForm submitLabel="Effacer définitivement" sendingLabel="Suppression…" danger onSubmit={submit}>
        <p>Effacer cette demande, sa réponse et ses fichiers ? Vous ne pourrez pas revenir en arrière.</p>
      </SubmitForm>
      <button type="button" className="link-button" onClick={() => setAsking(false)}>
        Annuler
      </button>
    </>
  )
}

function explainFailure({ failure, app, company }: Run): string {
  switch (failure) {
    case 'invalid_key':
      return 'La clé du connecteur est refusée. Un administrateur doit la remplacer, puis vous pourrez relancer.'
    case 'no_credit':
      return `Le crédit de votre organisation chez ${company} est épuisé. Il se recharge chez ${company}.`
    case 'rate_limited':
      return `${company} limite les demandes de votre organisation pour le moment. Relancez un peu plus tard.`
    case 'model_unavailable':
      return 'Le modèle du connecteur n’est plus proposé, ou ne sait pas utiliser un assistant. Un administrateur doit en choisir un autre.'
    case 'skill_missing':
      return `L’assistant n’existe plus chez ${company}. Renvoyez-le, puis relancez.`
    case 'refused':
      return `${app} a refusé cette demande. Reformulez-la, puis relancez.`
    case 'too_long':
      return 'Le travail était trop long pour l’IA. Demandez-lui moins à la fois, ou joignez moins de fichiers.'
    case 'component_error':
      return `Le composant ${app} n’a pas pu terminer : il contient une erreur ou dépasse une limite. Prévenez un administrateur, puis relancez.`
    case 'interrupted':
      return 'Le travail a été interrompu avant la fin. Relancez-le. L’IA a pu facturer la partie déjà faite.'
    default:
      return `${app} n’a pas pu terminer. Relancez dans quelques minutes.`
  }
}

function formatSize(size: number) {
  if (size < 1_024) return `${size} o`
  const [value, unit] = size < 1_024 ** 2 ? [size / 1_024, 'Ko'] : [size / 1_024 ** 2, 'Mo']
  return `${value.toLocaleString('fr', { maximumFractionDigits: 1 })} ${unit}`
}
