import { useEffect, useId, useState } from 'react'
import { ask, failureText, send, UNAVAILABLE, type ApiResult } from '../api.ts'
import { providers, type ProviderName } from '../assistants.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { Panel } from '../components/Panel.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { useListing } from '../listing.ts'
import { useOrganization } from '../session.tsx'

type Connector = {
  id: string
  name: string
  provider: ProviderName
  model: string
  modelLabel: string
  keyHint: string
  status: 'connected' | 'to_check'
  checkedAt: string
  assistants: number
}
type Model = { id: string; label: string }
/** Formulaire ouvert : un ajout, ou une action sur un connecteur. */
type Opened = 'add' | { action: 'edit' | 'key' | 'delete'; id: string }

const MAX_NAME = 60

export function ConnectorsPage() {
  const organization = useOrganization()
  const { data, failed, load } = useListing<{ connectors: Connector[] }>('/api/connectors')
  return (
    <PageCard title="Connecteurs" full>
      <p className="space-description">
        Un connecteur relie votre organisation à une IA, pour lancer vos assistants depuis Regissia.
      </p>
      {/* Changer d'organisation referme les formulaires ouverts sur l'ancienne. */}
      {data && <Connectors key={organization.id} connectors={data.connectors} load={load} />}
      {failed && !data && (
        <p className="notice notice-error" role="alert">
          {UNAVAILABLE}
        </p>
      )}
      {!failed && !data && <p role="status">Chargement…</p>}
    </PageCard>
  )
}

function Connectors({ connectors, load }: { connectors: Connector[]; load: () => Promise<unknown> }) {
  const [opened, setOpened] = useState<Opened>()
  const [notice, setNotice] = useState<Notice>()

  function open(next: Opened | undefined) {
    setNotice(undefined)
    setOpened(next)
  }
  /** Referme le formulaire. Le clavier reprend au titre, car le bouton d'ouverture avait disparu. */
  function close() {
    open(undefined)
    document.querySelector<HTMLElement>('h1')?.focus()
  }
  async function done(text: string) {
    await load()
    close()
    setNotice({ ok: true, text })
  }
  async function check(connector: Connector) {
    setNotice(undefined)
    const result = await send('POST', `/api/connectors/${connector.id}/check`)
    await load()
    setNotice(
      result === 'ok'
        ? { ok: true, text: `« ${connector.name} » fonctionne.` }
        : { ok: false, text: `« ${connector.name} » : ${explain(result)}` },
    )
  }

  function renderForm(connector: Connector) {
    if (typeof opened !== 'object' || opened.id !== connector.id) return undefined
    const props = { connector, onDone: done, onCancel: close }
    return (
      <div className="space-form">
        {opened.action === 'edit' && <EditForm {...props} />}
        {opened.action === 'key' && <KeyForm {...props} />}
        {opened.action === 'delete' && <DeleteForm {...props} />}
      </div>
    )
  }

  return (
    <>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {connectors.length === 0 && opened !== 'add' && (
        <p>
          Aucun connecteur pour l’instant. Il vous faudra une clé d’API, créée chez le fournisseur de l’IA. Sans
          connecteur, un assistant peut quand même être créé, puis téléchargé.
        </p>
      )}
      {opened === 'add' ? (
        <div className="space-form">
          <KeyForm onDone={done} onCancel={close} />
        </div>
      ) : (
        <button type="button" className="button" onClick={() => open('add')}>
          Ajouter un connecteur
        </button>
      )}
      <ul className="connectors">
        {connectors.map((connector) => (
          <li key={connector.id} className="connector">
            <h2>{connector.name}</h2>
            <p>
              <span className={`run-status run-${connector.status === 'connected' ? 'done' : 'failed'}`}>
                {connector.status === 'connected' ? 'Connecté' : 'À vérifier'}
              </span>{' '}
              {providers[connector.provider].app}, {connector.modelLabel}
            </p>
            <p className="hint">
              Clé se terminant par {connector.keyHint}. Vérifié le{' '}
              {new Date(connector.checkedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}.{' '}
              {describeUse(connector.assistants)}
            </p>
            <div className="panel-links" role="group" aria-label={`Actions sur ${connector.name}`}>
              <CheckButton onCheck={() => check(connector)} />
              {(['edit', 'key', 'delete'] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  className="link-button"
                  onClick={() => open({ action, id: connector.id })}
                >
                  {{ edit: 'Modifier', key: 'Remplacer la clé', delete: 'Supprimer' }[action]}
                </button>
              ))}
            </div>
            {renderForm(connector)}
          </li>
        ))}
      </ul>
    </>
  )
}

function describeUse(assistants: number) {
  if (assistants === 0) return 'Aucun assistant ne l’utilise.'
  return assistants === 1 ? 'Un assistant l’utilise.' : `${assistants} assistants l’utilisent.`
}

function CheckButton({ onCheck }: { onCheck: () => Promise<void> }) {
  const [checking, setChecking] = useState(false)
  async function start() {
    if (checking) return
    setChecking(true)
    await onCheck()
    setChecking(false)
  }
  return (
    <button type="button" className="link-button" aria-disabled={checking} onClick={() => void start()}>
      {checking ? 'Test en cours…' : 'Tester'}
    </button>
  )
}

type FormProps = { connector: Connector; onDone: (text: string) => Promise<void>; onCancel: () => void }

/** Ajout d'un connecteur, ou nouvelle clé d'un connecteur existant : la clé, puis un modèle qu'elle permet. */
function KeyForm({ connector, onDone, onCancel }: Omit<FormProps, 'connector'> & { connector?: Connector }) {
  const [provider, setProvider] = useState<ProviderName>(connector?.provider ?? 'anthropic')
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [errors, setErrors] = useState<{ name?: string; key?: string }>({})
  const [models, setModels] = useState<Model[]>()
  const [model, setModel] = useState('')
  const { app, company, keyUrl } = providers[provider]

  async function findModels(): Promise<Notice | undefined> {
    const found = {
      ...(!connector && checkName(name)),
      ...(!key.trim() && { key: 'Collez la clé créée chez le fournisseur.' }),
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return undefined
    const answer = await ask<{ models: Model[] }>('POST', '/api/connectors/models', { provider, key })
    if (answer.result === 'invalid_key' || answer.result === 'invalid_request') {
      setErrors({ key: `${company} refuse cette clé. Vérifiez qu’elle est entière et toujours active.` })
      return undefined
    }
    if (answer.result !== 'ok') return { ok: false, text: explain(answer.result) }
    const { models: available } = answer.data
    if (available.length === 0) return { ok: false, text: 'Cette clé ne donne accès à aucun modèle utilisable.' }
    setModels(available)
    setModel((available.find(({ id }) => id === connector?.model) ?? available[0]!).id)
    return undefined
  }

  async function save(): Promise<Notice | undefined> {
    const result = connector
      ? await send('PATCH', `/api/connectors/${connector.id}`, { key, model })
      : await send('POST', '/api/connectors', { name: name.trim(), provider, key, model })
    if (result === 'name_taken') {
      setErrors({ name: explain(result) })
      setModels(undefined)
      return undefined
    }
    if (result !== 'ok') return { ok: false, text: explain(result) }
    await onDone(connector ? `La clé de « ${connector.name} » est remplacée.` : `« ${name.trim()} » est connecté.`)
    return undefined
  }

  const title = connector ? `Nouvelle clé pour « ${connector.name} »` : 'Nouveau connecteur'
  if (models) {
    return (
      <Panel key="model" title={title} main onCancel={onCancel} onBack={() => setModels(undefined)}>
        <SubmitForm submitLabel="Enregistrer" sendingLabel="Enregistrement…" onSubmit={save}>
          <ModelSelect models={models} value={model} onChange={setModel} />
        </SubmitForm>
      </Panel>
    )
  }
  return (
    <Panel key="key" title={title} main onCancel={onCancel}>
      <SubmitForm submitLabel="Continuer" sendingLabel="Vérification de la clé…" onSubmit={findModels}>
        {!connector && (
          <>
            <fieldset className="radios">
              <legend>IA</legend>
              {(Object.keys(providers) as ProviderName[]).map((value) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="provider"
                    checked={provider === value}
                    onChange={() => setProvider(value)}
                  />
                  {providers[value].app}
                </label>
              ))}
            </fieldset>
            <Field
              label="Nom du connecteur"
              hint="C’est ce nom que vos collègues choisiront dans un assistant."
              value={name}
              onChange={(event) => setName(event.target.value)}
              error={errors.name}
            />
          </>
        )}
        <Field
          label="Clé d’API"
          type="password"
          autoComplete="off"
          hint="Elle est chiffrée. Personne ne pourra la relire dans Regissia."
          value={key}
          onChange={(event) => setKey(event.target.value)}
          error={errors.key}
        />
        <p className="hint">
          Créez-la dans{' '}
          <a href={keyUrl} target="_blank" rel="noreferrer">
            votre espace {company} (nouvel onglet)
          </a>
          . {company} facture son usage à votre organisation, à part d’un abonnement à {app}. C’est aussi là que se
          règle un plafond de dépense.
        </p>
      </SubmitForm>
    </Panel>
  )
}

function EditForm({ connector, onDone, onCancel }: FormProps) {
  const [name, setName] = useState(connector.name)
  const [model, setModel] = useState(connector.model)
  const [models, setModels] = useState<Model[]>()
  const [problem, setProblem] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const [errors, setErrors] = useState<{ name?: string }>({})

  useEffect(() => {
    let left = false
    setProblem(undefined)
    void ask<{ models: Model[] }>('POST', '/api/connectors/models', { connectorId: connector.id }).then((answer) => {
      if (left) return
      if (answer.result !== 'ok') return setProblem(explain(answer.result))
      const { models: available } = answer.data
      setModels(available)
      if (!available.some(({ id }) => id === connector.model)) setModel(available[0]?.id ?? '')
    })
    return () => {
      left = true
    }
  }, [connector.id, connector.model, attempt])

  async function submit(): Promise<Notice | undefined> {
    const found = checkName(name)
    setErrors(found)
    if (found.name) return undefined
    const change = {
      ...(name.trim() !== connector.name && { name: name.trim() }),
      ...(models && model && model !== connector.model && { model }),
    }
    if (Object.keys(change).length > 0) {
      const result = await send('PATCH', `/api/connectors/${connector.id}`, change)
      if (result === 'name_taken') return void setErrors({ name: explain(result) })
      if (result !== 'ok') return { ok: false, text: explain(result) }
    }
    await onDone(`« ${name.trim()} » est modifié.`)
    return undefined
  }

  return (
    <Panel title={`Modifier « ${connector.name} »`} onCancel={onCancel}>
      <SubmitForm submitLabel="Enregistrer" sendingLabel="Enregistrement…" onSubmit={submit}>
        <Field
          label="Nom du connecteur"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
        {models && <ModelSelect models={models} value={model} onChange={setModel} />}
        {!models && !problem && <p role="status">Recherche des modèles…</p>}
        {problem && (
          <div role="alert">
            <p>
              La liste des modèles n’a pas pu être récupérée. {problem}
            </p>
            <button type="button" className="link-button" onClick={() => setAttempt(attempt + 1)}>
              Réessayer
            </button>
          </div>
        )}
      </SubmitForm>
    </Panel>
  )
}

function DeleteForm({ connector, onDone, onCancel }: FormProps) {
  async function submit(): Promise<Notice | undefined> {
    const result = await send('DELETE', `/api/connectors/${connector.id}`)
    if (result !== 'ok' && result !== 'not_found') return { ok: false, text: explain(result) }
    await onDone(`« ${connector.name} » est supprimé.`)
    return undefined
  }
  return (
    <Panel title={`Supprimer « ${connector.name} »`} onCancel={onCancel}>
      <SubmitForm submitLabel="Supprimer définitivement" sendingLabel="Suppression…" danger onSubmit={submit}>
        {/* Le clavier arrive sur la question, pas sur le bouton qui supprime. */}
        <p tabIndex={-1}>
          Supprimer ce connecteur et sa clé ? {describeUse(connector.assistants)}
          {connector.assistants > 0 && ' Il faudra leur en choisir un autre avant de les lancer.'} Les résultats déjà
          reçus sont conservés.
        </p>
      </SubmitForm>
    </Panel>
  )
}

type ModelSelectProps = { models: Model[]; value: string; onChange: (id: string) => void }

function ModelSelect({ models, value, onChange }: ModelSelectProps) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>Modèle</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-describedby={`${id}-aide`}>
        {models.map((model) => (
          <option key={model.id} value={model.id}>
            {model.label}
          </option>
        ))}
      </select>
      <p id={`${id}-aide`} className="hint">
        Liste fournie par l’IA pour cette clé. Le prix dépend du modèle.
      </p>
    </div>
  )
}

function checkName(name: string): { name?: string } {
  const { length } = name.trim()
  if (length === 0) return { name: 'Donnez un nom au connecteur.' }
  return length > MAX_NAME ? { name: `${length} caractères, pour ${MAX_NAME} au maximum.` } : {}
}

function explain(result: ApiResult): string {
  switch (result) {
    case 'name_taken':
      return 'Un connecteur porte déjà ce nom.'
    case 'invalid_key':
      return 'L’IA refuse la clé. Remplacez-la.'
    case 'unknown_model':
      return 'L’IA ne propose plus ce modèle avec cette clé. Choisissez-en un autre.'
    case 'too_many_connectors':
      return 'Votre organisation a atteint la limite de 20 connecteurs.'
    case 'not_found':
      return 'Ce connecteur n’existe plus.'
    default:
      return failureText(result)
  }
}
