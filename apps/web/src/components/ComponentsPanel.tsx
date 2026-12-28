import { useId, useRef, useState } from 'react'
import { ask, download, failureText, send, type ApiResult, type Refusal } from '../api.ts'
import { INSTALLED } from '../assistants.ts'
import { AiIcon } from './AiIcon.tsx'
import { Panel } from './Panel.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'

/** Une IA proposée dans l'organisation. `slug` et `hosts` : seulement si l'organisation l'a installée. */
export type AiComponent = {
  provider: string
  app: string
  company: string
  icon?: string
  keyUrl: string
  slug: string | null
  hosts: string[] | null
  installedAt: string | null
  connectors: number
  assistants: number
}
type Preview = {
  slug: string
  app: string
  company: string
  icon?: string
  keyUrl: string
  hosts: string[]
  notice?: string
  fingerprint: string
  replaces: boolean
  addedHosts: string[]
}

const MAX_SIZE = 1_024 * 1_024

type ComponentsPanelProps = {
  components: AiComponent[]
  /** Recharge la page, qui propose alors les IA du moment. */
  onChanged: () => Promise<unknown>
}

/** IA disponibles dans l'organisation, et composants qu'elle a installés. */
export function ComponentsPanel({ components, onChanged }: ComponentsPanelProps) {
  const [opened, setOpened] = useState<'install' | { remove: string }>()
  const [notice, setNotice] = useState<Notice>()
  const title = useRef<HTMLHeadingElement>(null)
  const installed = components.filter(({ slug }) => slug !== null)
  const provided = components.filter(({ slug }) => slug === null)

  function open(next: typeof opened) {
    setNotice(undefined)
    setOpened(next)
  }
  function close() {
    open(undefined)
    title.current?.focus()
  }
  async function done(text: string) {
    await onChanged()
    close()
    setNotice({ ok: true, text })
  }
  async function saveTemplate() {
    const result = await download('/api/components/template', 'modele-composant.js')
    setNotice(
      result === 'ok'
        ? { ok: true, text: 'Le modèle est téléchargé. Ses commentaires expliquent comment le compléter.' }
        : { ok: false, text: explain({ result }) },
    )
  }

  return (
    <section className="section" aria-labelledby="ia-disponibles">
      <h2 id="ia-disponibles" ref={title} tabIndex={-1}>
        IA disponibles
      </h2>
      <p id="ia-fournies">Fournies par Regissia :</p>
      <ul className="provided" aria-labelledby="ia-fournies">
        {provided.map(({ provider, app, icon }) => (
          <li key={provider} className="with-icon">
            <AiIcon app={app} icon={icon} />
            {app}
          </li>
        ))}
      </ul>
      <p>
        Pour vous connecter à une autre IA,
        installez son composant : un fichier qui apprend à Regissia à dialoguer avec elle.
      </p>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      {opened === 'install' ? (
        <div className="space-form">
          <InstallForm onDone={done} onCancel={close} />
        </div>
      ) : (
        <div className="panel-links">
          <button type="button" className="button button-light" onClick={() => open('install')}>
            Installer un composant
          </button>
          <button type="button" className="link-button" onClick={() => void saveTemplate()}>
            Télécharger un modèle à compléter
          </button>
        </div>
      )}
      <ul className="connectors">
        {installed.map((component) => (
          <li key={component.provider} className="connector">
            <h3 className="with-icon">
              <AiIcon app={component.app} icon={component.icon} />
              {component.app}
            </h3>
            <p>
              {INSTALLED}, {component.company}
            </p>
            <p className="hint">
              Installé le {new Date(component.installedAt!).toLocaleDateString('fr-FR', { dateStyle: 'long' })}. Peut
              joindre {component.hosts!.join(', ')}. {describeUse(component)}
            </p>
            <div className="panel-links" role="group" aria-label={`Actions sur le composant ${component.app}`}>
              <button type="button" className="link-button" onClick={() => open('install')}>
                Remplacer
              </button>
              <button type="button" className="link-button" onClick={() => open({ remove: component.provider })}>
                Retirer
              </button>
            </div>
            {typeof opened === 'object' && opened.remove === component.provider && (
              <div className="space-form">
                <RemoveForm component={component} onDone={done} onCancel={close} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

const plural = (count: number, word: string) => `${count === 1 ? 'un' : count} ${word}${count === 1 ? '' : 's'}`

function describeUse({ connectors, assistants }: AiComponent) {
  if (connectors === 0) return 'Aucun connecteur ne l’utilise.'
  return `Utilisé par ${plural(connectors, 'connecteur')} et ${assistants === 0 ? 'aucun assistant' : plural(assistants, 'assistant')}.`
}

type FormProps = { onDone: (text: string) => Promise<void>; onCancel: () => void }

/** Le fichier, puis ce qu'il pourra faire. Rien n'est installé avant la confirmation. */
function InstallForm({ onDone, onCancel }: FormProps) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string>()
  const [read, setRead] = useState<{ source: string; preview: Preview }>()

  function refuse(text: string) {
    setError(text)
    return undefined
  }
  async function readFile(): Promise<undefined> {
    const file = field.current?.files?.[0]
    if (!file) return refuse('Choisissez le fichier du composant.')
    if (file.size > MAX_SIZE) return refuse(explain({ result: 'too_large' }))
    setError(undefined)
    const source = await file.text().catch(() => '')
    if (!source) return refuse('Ce fichier est vide ou illisible.')
    const answer = await ask<{ component: Preview }>('POST', '/api/components/preview', { source })
    if (answer.result !== 'ok') return refuse(explain(answer))
    setRead({ source, preview: answer.data.component })
    return undefined
  }

  if (read) return <ConfirmForm {...read} onDone={onDone} onCancel={onCancel} onBack={() => setRead(undefined)} />
  return (
    <Panel key="file" title="Installer un composant" onCancel={onCancel}>
      <SubmitForm submitLabel="Continuer" sendingLabel="Lecture du fichier…" onSubmit={readFile}>
        <div className="field">
          <label htmlFor={id}>Fichier du composant</label>
          <input
            ref={field}
            id={id}
            type="file"
            accept=".js,.mjs,text/javascript"
            aria-describedby={error ? `${id}-aide ${id}-erreur` : `${id}-aide`}
            aria-invalid={error ? true : undefined}
          />
          <p id={`${id}-aide`} className="hint">
            Un seul fichier JavaScript, de 1 Mo au maximum. Vous verrez ce qu’il peut faire avant de l’installer.
          </p>
          {error && (
            <p id={`${id}-erreur`} className="error">
              {error}
            </p>
          )}
        </div>
      </SubmitForm>
    </Panel>
  )
}

type ConfirmFormProps = FormProps & { source: string; preview: Preview; onBack: () => void }

function ConfirmForm({ source, preview, onDone, onCancel, onBack }: ConfirmFormProps) {
  const { slug, app, company, icon, hosts, notice, fingerprint, replaces, addedHosts } = preview

  async function submit(): Promise<Notice | undefined> {
    const answer = await ask('PUT', `/api/components/${slug}`, { source, fingerprint })
    if (answer.result !== 'ok') return { ok: false, text: explain(answer) }
    await onDone(
      replaces
        ? `Le composant ${app} est remplacé.`
        : `${app} est installé. Vous pouvez maintenant ajouter un connecteur vers cette IA.`,
    )
    return undefined
  }

  return (
    <Panel key="confirm" title={replaces ? `Remplacer ${app} ?` : `Installer ${app} ?`} onCancel={onCancel} onBack={onBack}>
      <SubmitForm
        submitLabel={replaces ? 'Accepter et remplacer' : 'Accepter et installer'}
        sendingLabel="Installation…"
        onSubmit={submit}
      >
        {/* Le clavier arrive sur ce que l'on accepte, pas sur le bouton. */}
        <p className="with-icon">
          <AiIcon app={app} icon={icon} />
          <span tabIndex={-1}>
            Ce composant se présente comme <strong>{app}</strong>, de la société <strong>{company}</strong>. Regissia
            n’a vérifié ni son code, ni son icône, ni son auteur.
          </span>
        </p>
        <p>Il pourra envoyer des données à {hosts.length === 1 ? 'cette adresse' : 'ces adresses'} :</p>
        <ul className="hosts">
          {hosts.map((host) => (
            <li key={host}>
              {host}
              {addedHosts.includes(host) && <span className="badge">Nouvelle</span>}
            </li>
          ))}
        </ul>
        <p className="notice notice-warning">
          {hosts.length === 1 ? 'Elle recevra' : 'Elles recevront'} la clé d’API, les assistants, leurs demandes et les
          fichiers joints. Acceptez seulement si vous connaissez l’auteur du fichier et{' '}
          {hosts.length === 1 ? 'cette adresse' : 'ces adresses'}.
        </p>
        {addedHosts.length > 0 && (
          <p className="notice notice-warning">
            Une adresse s’ajoute : les clés déjà saisies pour cette IA ne serviront plus tant qu’elles ne sont pas
            saisies à nouveau.
          </p>
        )}
        {notice && <p className="hint">Limite indiquée par le composant : {notice}</p>}
      </SubmitForm>
    </Panel>
  )
}

function RemoveForm({ component, onDone, onCancel }: FormProps & { component: AiComponent }) {
  const { slug, app, connectors } = component
  async function submit(): Promise<Notice | undefined> {
    const result = await send('DELETE', `/api/components/${slug}`)
    if (result !== 'ok' && result !== 'not_found') return { ok: false, text: explain({ result }) }
    await onDone(`Le composant ${app} est retiré.`)
    return undefined
  }
  return (
    <Panel title={`Retirer ${app}`} onCancel={onCancel}>
      <SubmitForm submitLabel="Retirer le composant" sendingLabel="Retrait…" danger onSubmit={submit}>
        <p tabIndex={-1}>
          Retirer ce composant ? {describeUse(component)}
          {connectors > 0 && ' Ils ne pourront plus servir, sauf si vous réinstallez le composant.'} Les assistants et
          les résultats sont conservés.
        </p>
      </SubmitForm>
    </Panel>
  )
}

const fields: Record<string, string> = {
  id: 'l’identifiant (id)',
  app: 'le nom de l’IA (app)',
  company: 'la société (company)',
  keyUrl: 'la page où créer une clé (keyUrl)',
  hosts: 'les adresses à joindre (hosts)',
  icon: 'l’icône, une image SVG de 10 000 caractères au maximum (icon),',
  notice: 'la limite à signaler (notice)',
  listModels: 'l’action qui liste les modèles (listModels)',
  run: 'l’action qui lance un assistant (run)',
  upload: 'l’action qui envoie un assistant (upload)',
  exists: 'l’action qui retrouve un assistant envoyé (exists)',
}

function explain({ result, problem, field = '' }: { result: ApiResult } & Partial<Refusal>): string {
  const what = fields[field] ?? field
  switch (result) {
    case 'invalid_component':
      if (problem === 'missing_field') return `Ce composant est incomplet : il manque ${what}.`
      if (problem === 'invalid_field') return `Ce composant n’est pas valide : ${what} n’a pas la forme attendue.`
      return 'Ce fichier n’est pas un composant, ou contient une erreur qui empêche de le lire.'
    case 'too_large':
      return 'Ce fichier dépasse 1 Mo.'
    case 'too_many_components':
      return 'Votre organisation a atteint la limite de 10 composants installés. Retirez-en un d’abord.'
    case 'changed':
      return 'Le fichier a changé depuis sa lecture. Choisissez-le à nouveau.'
    case 'not_found':
      return 'Ce composant n’existe plus.'
    default:
      return failureText(result)
  }
}
