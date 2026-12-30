import { useState } from 'react'
import { send, UNAVAILABLE } from '../api.ts'
import { AiIcon } from '../components/AiIcon.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { Panel } from '../components/Panel.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { useListing } from '../listing.ts'
import { useOrganization } from '../session.tsx'
import { explainTool, listNames, type ManagedTool } from '../tools.ts'

export function ToolsPage() {
  const organization = useOrganization()
  const { data, failed, load } = useListing<{ tools: ManagedTool[] }>('/api/tools')
  return (
    <PageCard title="Outils" full>
      <p className="space-description">
        Un outil permet à vos assistants d’utiliser une application, avec le compte de chaque personne. Choisissez ceux
        que votre organisation autorise.
      </p>
      {/* Changer d'organisation referme les formulaires ouverts sur l'ancienne. */}
      {data && <Tools key={organization.id} tools={data.tools} load={load} />}
      {failed && !data && (
        <p className="notice notice-error" role="alert">
          {UNAVAILABLE}
        </p>
      )}
      {!failed && !data && <p role="status">Chargement…</p>}
    </PageCard>
  )
}

function Tools({ tools, load }: { tools: ManagedTool[]; load: () => Promise<unknown> }) {
  const [opened, setOpened] = useState<string>()
  const [notice, setNotice] = useState<string>()

  function open(tool: string | undefined) {
    setNotice(undefined)
    setOpened(tool)
  }
  /** Referme le formulaire. Le clavier reprend au titre, car le bouton d'ouverture avait disparu. */
  function close() {
    open(undefined)
    document.querySelector<HTMLElement>('h1')?.focus()
  }
  async function change({ id, name, active }: ManagedTool): Promise<Notice | undefined> {
    const result = await send(active ? 'DELETE' : 'PUT', `/api/tools/${id}`)
    // Un autre ADMIN a pu le désactiver au même moment.
    if (result !== 'ok' && !(active && result === 'not_found')) return { ok: false, text: explainTool(result, name) }
    await load()
    close()
    setNotice(active ? `${name} est désactivé.` : `${name} est actif. Vous pouvez le donner à vos assistants.`)
    return undefined
  }

  return (
    <>
      <div role="status">{notice && <p className="notice">{notice}</p>}</div>
      <ul className="connectors">
        {tools.map((tool) => {
          const { id, name, company, icon, summary, onlyWith, active, configured } = tool
          return (
            <li key={id} className="connector">
              <h2 className="with-icon">
                <AiIcon app={name} icon={icon} />
                {name}
              </h2>
              <p>
                <span className={active ? 'run-status run-done' : 'run-status run-idle'}>{active ? 'Actif' : 'Inactif'}</span>{' '}
                {summary}
              </p>
              {onlyWith && <p>Disponible uniquement avec {listNames(onlyWith.map(({ app }) => app))}.</p>}
              {active && <p className="hint">{describeUse(tool)}</p>}
              {!configured && (
                <p className="hint">
                  {active ? 'Il ne peut pas servir pour le moment' : 'Il ne peut pas encore être activé'} : son réglage
                  manque sur le serveur de Regissia.
                </p>
              )}
              {opened !== id && (active || configured) && (
                <button type="button" className="link-button" onClick={() => open(id)}>
                  {active ? 'Désactiver' : 'Activer'}{' '}
                  <span className="visually-hidden">{name}</span>
                </button>
              )}
              {opened === id && (
                <div className="space-form">
                  <Panel title={`${active ? 'Désactiver' : 'Activer'} ${name}`} onCancel={close}>
                    <SubmitForm
                      submitLabel={active ? `Désactiver ${name}` : `Activer ${name}`}
                      sendingLabel={active ? 'Désactivation…' : 'Activation…'}
                      danger={active}
                      onSubmit={() => change(tool)}
                    >
                      {active ? (
                        // Le clavier arrive sur la question, pas sur le bouton.
                        <p tabIndex={-1}>
                          Désactiver {name} ? {describeUse(tool)} Les accès à ces comptes seront effacés de Regissia. Les
                          assistants garderont leur réglage, sans pouvoir utiliser {name}.
                        </p>
                      ) : (
                        <Consequences name={name} company={company} />
                      )}
                    </SubmitForm>
                  </Panel>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Consequences({ name, company }: { name: string; company: string }) {
  return (
    <>
      <p tabIndex={-1}>Voici ce que vous autorisez dans votre organisation :</p>
      <ul>
        <li>Chaque personne pourra relier son propre compte {name}. Un assistant n’y voit que ce qu’elle y voit.</li>
        <li>Ce qu’un assistant y lit est envoyé à son IA, et peut figurer dans le résultat, visible des membres qui consultent cet assistant.</li>
        <li>Il n’y modifie rien sans l’accord de la personne, demandé à chaque fois.</li>
        <li>{company} reçoit les recherches et les modifications demandées par l’assistant.</li>
      </ul>
    </>
  )
}

function describeUse({ assistants, accounts }: ManagedTool) {
  const used = assistants === 0 ? 'Aucun assistant ne l’utilise' : assistants === 1 ? 'Un assistant l’utilise' : `${assistants} assistants l’utilisent`
  const linked = accounts === 0 ? 'aucun compte n’est relié' : accounts === 1 ? 'un compte est relié' : `${accounts} comptes sont reliés`
  return `${used}, et ${linked}.`
}
