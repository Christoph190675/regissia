import { useState } from 'react'
import { download, send } from '../api.ts'
import { INSTALLED, type Assistant, type AssistantConnector } from '../assistants.ts'
import { useUser } from '../session.tsx'
import { listNames } from '../tools.ts'
import { AiIcon } from './AiIcon.tsx'
import { explainAssistant, NoConnector } from './AssistantWizard.tsx'
import { ImportGuides } from './ImportGuides.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'

type ExportPanelProps = {
  assistant: Assistant
  /** L'organisation a au moins un connecteur, ou rien tant qu'on ne le sait pas. */
  hasConnectors: boolean | undefined
  /** Absent sans le droit de modifier. */
  onChoose: (() => void) | undefined
  onChanged: () => Promise<unknown>
}

/** Envoi de l'assistant à son IA, et téléchargement pour les autres. */
export function ExportPanel({ assistant, hasConnectors, onChoose, onChanged }: ExportPanelProps) {
  const canExport = useUser().claims.includes('ASSISTANT:EXPORT')
  const { connector, upload } = assistant
  const usable = connector && isUsable(connector)
  const skilled = assistant.competences.length > 0
  return (
    <section className="section" aria-labelledby="ia">
      <h2 id="ia">Son IA</h2>
      {connector ? (
        <>
          <p className="with-icon">
            <AiIcon {...connector} />
            <span>
              <strong>{connector.name}</strong>
              <span className="hint block">
                {connector.app}, {connector.modelLabel}
                {connector.installed && `. ${INSTALLED}.`}
              </span>
            </span>
          </p>
          {connector.status === 'to_check' && (
            <p className="notice notice-warning">
              Ce connecteur est à vérifier par un administrateur : sa clé ou son modèle ne convient plus.
            </p>
          )}
          {!usable && (
            <>
              <p className="notice notice-warning">
                {connector.status === 'unsupported'
                  ? `${connector.app} n’est plus pris en charge dans votre organisation. Choisissez un autre connecteur pour lancer cet assistant.`
                  : 'La clé de ce connecteur est à ressaisir par un administrateur, sur la page « Connecteurs ».'}
              </p>
              {onChoose && (
                <button type="button" className="link-button" onClick={onChoose}>
                  Choisir un autre connecteur
                </button>
              )}
            </>
          )}
          <div role="status">
            {usable && <p>{describeUpload(upload)}</p>}
            {usable && upload.state === 'up_to_date' && (
              <p className="hint">
                Vous pouvez le lancer d’ici. Il n’apparaît pas dans l’application {connector.app} :
                pour l’y utiliser, téléchargez-le.
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <p>Aucun connecteur choisi. Il en faut un pour lancer cet assistant depuis Regissia.</p>
          {hasConnectors === false && <NoConnector />}
          {hasConnectors && onChoose && (
            <button type="button" className="link-button" onClick={onChoose}>
              Choisir un connecteur
            </button>
          )}
        </>
      )}
      {canExport && usable && skilled && upload.state !== 'not_needed' && (
        <SendForm assistant={assistant} company={connector.company} onSent={onChanged} />
      )}
      {canExport && skilled && <Download assistant={assistant} />}
      {canExport && !skilled && (
        <p>Cet assistant n’a pas de compétence. Donnez-lui-en une pour l’envoyer à son IA ou le télécharger.</p>
      )}
    </section>
  )
}

/** Son composant est présent, et sa clé peut servir. */
export const isUsable = ({ status }: AssistantConnector) => status !== 'unsupported' && status !== 'key_to_renew'

function describeUpload({ state, uploadedAt }: Assistant['upload']) {
  const date = uploadedAt && `le ${new Date(uploadedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}`
  if (state === 'not_needed') return 'Aucun envoi à faire : cette IA ne le conserve pas, il lui est transmis à chaque lancement.'
  if (state === 'never') return 'Jamais envoyé.'
  if (state === 'up_to_date') return `À jour, envoyé ${date}.`
  return (
    <>
      <span className="badge badge-first">À renvoyer</span>
      {date ? `Il a changé depuis son envoi ${date}.` : 'Il n’a pas encore été envoyé avec ce connecteur.'}
    </>
  )
}

type SendFormProps = { assistant: Assistant; company: string; onSent: () => Promise<unknown> }

function SendForm({ assistant, company, onSent }: SendFormProps) {
  const { state } = assistant.upload

  async function submit(): Promise<Notice | undefined> {
    const result = await send('POST', `/api/assistants/${assistant.id}/upload`)
    await onSent()
    return result === 'ok' ? undefined : { ok: false, text: explainAssistant(result) }
  }

  return (
    <SubmitForm submitLabel={state === 'never' ? 'Envoyer à l’IA' : 'Renvoyer à l’IA'} sendingLabel="Envoi…" onSubmit={submit}>
      <p className="hint">
        Regissia transmet à {company} le nom, la description, les compétences et le contexte de l’espace, puis vos demandes
        et leurs fichiers quand vous lancez l’assistant. {company} facture cet usage à votre organisation.
      </p>
    </SubmitForm>
  )
}

function Download({ assistant }: { assistant: Assistant }) {
  const [notice, setNotice] = useState<Notice>()

  async function start() {
    setNotice(undefined)
    const result = await download(`/api/assistants/${assistant.id}/skill`, 'assistant.zip')
    setNotice(
      result === 'ok'
        ? { ok: true, text: 'Le fichier est téléchargé. Suivez les étapes de votre IA ci-dessous.' }
        : { ok: false, text: explainAssistant(result) },
    )
  }

  return (
    <section className="section" aria-labelledby="telecharger">
      <h2 id="telecharger">L’utiliser dans votre application</h2>
      <p>Téléchargez l’assistant, puis ajoutez le fichier à votre IA, sans le décompresser.</p>
      {assistant.tools.length > 0 && (
        <p className="notice notice-warning">
          Le fichier cite ses outils ({listNames(assistant.tools.map(({ name }) => name))}), mais ne contient aucun accès.
          Reliez ces applications dans l’autre IA, si elle et votre abonnement le permettent. L’accord que Regissia
          demande avant chaque modification ne s’y applique pas.
        </p>
      )}
      <button type="button" className="button button-wide button-light" onClick={() => void start()}>
        Télécharger l’assistant
      </button>
      <div role="status">
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-error'}>{notice.text}</p>}
      </div>
      <ImportGuides />
    </section>
  )
}
