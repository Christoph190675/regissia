import { Fragment, useEffect, useId, useState } from 'react'
import { ask, failureText, send, UNAVAILABLE, type ApiResult } from '../api.ts'
import { INSTALLED, type ConnectorStatus } from '../assistants.ts'
import { AiIcon } from '../components/AiIcon.tsx'
import { ComponentsPanel, type AiComponent } from '../components/ComponentsPanel.tsx'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { Panel } from '../components/Panel.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { useListing } from '../listing.ts'
import { useOrganization } from '../session.tsx'

type Connector = {
  id: string
  name: string
  provider: string
  app: string
  icon: string | null
  installed: boolean
  model: string
  modelLabel: string
  keyHint: string
  status: ConnectorStatus
  checkedAt: string
  assistants: number
  /** Son modèle sait utiliser des outils. */
  usesTools: boolean
  assistantsWithTools: number
}
type Model = { id: string; label: string; usesTools: boolean }
/** Formulaire ouvert : un ajout, ou une action sur un connecteur. */
type Opened = 'add' | { action: 'edit' | 'key' | 'delete'; id: string }

const MAX_NAME = 60

export function ConnectorsPage() {
  const organization = useOrganization()
  const connectors = useListing<{ connectors: Connector[] }>('/api/connectors')
  const components = useListing<{ components: AiComponent[] }>('/api/components')
  const ready = connectors.data && components.data
  const failed = connectors.failed || components.failed
  const load = () => Promise.all([connectors.load(), components.load()])
  return (
    <PageCard title="Connecteurs" full>
      <p className="space-description">
        Un connecteur relie votre organisation à une IA, pour lancer vos assistants depuis Regissia.
      </p>
      {/* Changer d'organisation referme les formulaires ouverts sur l'ancienne. */}
      {ready && (
        <Fragment key={organization.id}>
          <Connectors connectors={connectors.data!.connectors} components={components.data!.components} load={load} />
          <ComponentsPanel components={components.data!.components} onChanged={load} />
        </Fragment>
      )}
      {failed && !ready && (
        <p className="notice notice-error" role="alert">
          {UNAVAILABLE}
        </p>
      )}
      {!failed && !ready && <p role="status">Chargement…</p>}
    </PageCard>
  )
}

type ConnectorsProps = { connectors: Connector[]; components: AiComponent[]; load: () => Promise<unknown> }

function Connectors({ connectors, components, load }: ConnectorsProps) {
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
        {opened.action === 'key' && <KeyForm {...props} components={components} />}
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
          <KeyForm components={components} onDone={done} onCancel={close} />
        </div>
      ) : (
        <button type="button" className="button" onClick={() => open('add')}>
          Ajouter un connecteur
        </button>
      )}
      <ul className="connectors">
        {connectors.map((connector) => (
          <li key={connector.id} className="connector">
            <h2 className="with-icon">
              <AiIcon {...connector} />
              {connector.name}
            </h2>
            <p>
              <span className={`run-status run-${connector.status === 'connected' ? 'done' : 'failed'}`}>
                {statusLabels[connector.status]}
              </span>{' '}
              {connector.app}, {connector.modelLabel}
              {connector.installed && `. ${INSTALLED}.`}
            </p>
            {connector.status === 'unsupported' && (
              <p>Le composant de cette IA n’est plus installé. Réinstallez-le, ou supprimez ce connecteur.</p>
            )}
            {connector.status === 'key_to_renew' && (
              <p>Le composant peut maintenant joindre une adresse de plus. Ressaisissez la clé si vous l’acceptez.</p>
            )}
            <p className="hint">
              Clé se terminant par {connector.keyHint}. Vérifié le{' '}
              {new Date(connector.checkedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}.{' '}
              {describeUse(connector.assistants)}
            </p>
            <div className="panel-links" role="group" aria-label={`Actions sur ${connector.name}`}>
              {isUsable(connector) && <CheckButton onCheck={() => check(connector)} />}
              {actionsOn(connector).map((action) => (
                <button
                  key={action}
                  type="button"
                  className="link-button"
                  onClick={() => open({ action, id: connector.id })}
                >
                  {{ edit: 'Modifier', key: isUsable(connector) ? 'Remplacer la clé' : 'Ressaisir la clé', delete: 'Supprimer' }[action]}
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

const statusLabels: Record<ConnectorStatus, string> = {
  connected: 'Connecté',
  to_check: 'À vérifier',
  key_to_renew: 'Clé à ressaisir',
  unsupported: 'Plus pris en charge',
}

const isUsable = ({ status }: Connector) => status === 'connected' || status === 'to_check'

function actionsOn({ status }: Connector) {
  if (status === 'unsupported') return ['delete'] as const
  return status === 'key_to_renew' ? (['key', 'delete'] as const) : (['edit', 'key', 'delete'] as const)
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

type KeyFormProps = Omit<FormProps, 'connector'> & { connector?: Connector; components: AiComponent[] }
type FormProps = { connector: Connector; onDone: (text: string) => Promise<void>; onCancel: () => void }

/** Ajout d'un connecteur, ou nouvelle clé d'un connecteur existant : la clé, puis un modèle qu'elle permet. */
function KeyForm({ connector, components, onDone, onCancel }: KeyFormProps) {
  const [provider, setProvider] = useState(connector?.provider ?? components[0]!.provider)
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [errors, setErrors] = useState<{ name?: string; key?: string }>({})
  const [models, setModels] = useState<Model[]>()
  const [model, setModel] = useState('')
  const chosen = components.find((component) => component.provider === provider)

  async function findModels(): Promise<Notice | undefined> {
    const found = {
      ...(!connector && checkName(name)),
      ...(!key.trim() && { key: 'Collez la clé créée chez le fournisseur.' }),
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return undefined
    const answer = await ask<{ models: Model[] }>('POST', '/api/connectors/models', { provider, key })
    if (answer.result === 'invalid_key' || answer.result === 'invalid_request') {
      setErrors({ key: `${chosen?.company} refuse cette clé. Vérifiez qu’elle est entière et toujours active.` })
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

  // Le composant a été retiré pendant la saisie.
  if (!chosen) return <p role="alert">{explain('unknown_provider')}</p>
  const { app, company, keyUrl, hosts } = chosen
  const title = connector ? `Nouvelle clé pour « ${connector.name} »` : 'Nouveau connecteur'
  if (models) {
    return (
      <Panel key="model" title={title} main onCancel={onCancel} onBack={() => setModels(undefined)}>
        <SubmitForm submitLabel="Enregistrer" sendingLabel="Enregistrement…" onSubmit={save}>
          <ModelSelect models={models} value={model} onChange={setModel} connector={connector} />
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
              {components.map((component) => (
                <label key={component.provider}>
                  <input
                    type="radio"
                    name="provider"
                    checked={provider === component.provider}
                    onChange={() => setProvider(component.provider)}
                  />
                  <AiIcon app={component.app} icon={component.icon} />
                  <span>
                    {component.app}{' '}
                    {component.hosts && <span className="hint block">{INSTALLED}</span>}
                  </span>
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
        {hosts && (
          <p className="notice notice-warning">
            Ce composant a été installé par votre organisation. La clé et les données seront envoyées à{' '}
            {hosts.join(', ')}.
          </p>
        )}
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
        {models && <ModelSelect models={models} value={model} onChange={setModel} connector={connector} />}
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

type ModelSelectProps = { models: Model[]; value: string; onChange: (id: string) => void; connector: Connector | undefined }

function ModelSelect({ models, value, onChange, connector }: ModelSelectProps) {
  const id = useId()
  const concerned = connector?.usesTools ? connector.assistantsWithTools : 0
  const loses = concerned > 0 && models.find((model) => model.id === value)?.usesTools === false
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
      <div role="status">
        {loses && (
          <p className="notice notice-warning">
            Ce modèle n’utilise pas d’outils.{' '}
            {concerned === 1 ? 'Un assistant perdra l’usage des siens' : `${concerned} assistants perdront l’usage des leurs`}{' '}
            tant que ce modèle sera choisi.
          </p>
        )}
      </div>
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
    case 'unknown_provider':
    case 'unsupported':
      return 'Le composant de cette IA n’est plus installé.'
    case 'key_to_renew':
      return 'Ressaisissez la clé : le composant peut maintenant joindre une adresse de plus.'
    case 'too_many_connectors':
      return 'Votre organisation a atteint la limite de 20 connecteurs.'
    case 'not_found':
      return 'Ce connecteur n’existe plus.'
    default:
      return failureText(result)
  }
}
