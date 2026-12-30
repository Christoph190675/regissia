import { useEffect, useState } from 'react'
import { ask, UNAVAILABLE } from '../api.ts'
import { useUser } from '../session.tsx'
import { explainTool, useToolAccounts, type Tool, type ToolAccount } from '../tools.ts'
import { AiIcon } from './AiIcon.tsx'
import { LinkAccount } from './LinkAccount.tsx'
import { SubmitForm, type Notice } from './SubmitForm.tsx'

/** Applications que la personne a reliées, et celles qu'elle peut encore relier. */
export function LinkedAccounts() {
  const { claims } = useUser()
  const canLink = claims.includes('ASSISTANT:EXPORT')
  const { accounts, load } = useToolAccounts()
  const tools = useActiveTools(canLink && claims.includes('ASSISTANT:READ'))
  const [notice, setNotice] = useState<Notice>()

  if (accounts === 'failed') {
    return (
      <Section>
        <p role="alert">{UNAVAILABLE}</p>
      </Section>
    )
  }
  const others = accounts ? tools.filter(({ id }) => !accounts.some(({ tool }) => tool === id)) : []
  // Rien à montrer à une personne qui ne peut pas relier de compte.
  if (!canLink && !notice && !accounts?.length) return null

  async function removed(text: Notice) {
    await load()
    setNotice(text)
  }

  return (
    <Section>
      <p>
        Vos assistants utilisent ces applications avec votre compte. Vos collègues ne peuvent ni s’en servir, ni voir
        de quel compte il s’agit.
      </p>
      <div role="status">
        {!accounts && 'Chargement…'}
        {accounts?.length === 0 && others.length === 0 && !notice && (
          <p>Aucun compte relié. Votre organisation n’a pas encore activé d’outil.</p>
        )}
        {notice && <p className={notice.ok ? 'notice' : 'notice notice-warning'}>{notice.text}</p>}
      </div>
      <ul className="tools">
        {accounts?.map((account) => (
          <li key={account.tool}>
            <LinkedAccount account={account} canLink={canLink} onRemoved={removed} />
          </li>
        ))}
        {others.map(({ id, name, icon }) => (
          <li key={id}>
            <p className="with-icon">
              <AiIcon app={name} icon={icon} />
              <strong>{name}</strong>
            </p>
            <LinkAccount tool={id} name={name} />
          </li>
        ))}
      </ul>
    </Section>
  )
}

const Section = ({ children }: { children: React.ReactNode }) => (
  <section className="section">
    <h2 tabIndex={-1} id="comptes-relies">
      Mes comptes reliés
    </h2>
    {children}
  </section>
)

function useActiveTools(enabled: boolean) {
  const [tools, setTools] = useState<Tool[]>([])
  useEffect(() => {
    if (!enabled) return
    let left = false
    void ask<{ tools: Tool[] }>('GET', '/api/tools').then((answer) => {
      if (!left && answer.result === 'ok') setTools(answer.data.tools.filter(({ active }) => active))
    })
    return () => {
      left = true
    }
  }, [enabled])
  return tools
}

type LinkedAccountProps = { account: ToolAccount; canLink: boolean; onRemoved: (notice: Notice) => Promise<void> }

function LinkedAccount({ account, canLink, onRemoved }: LinkedAccountProps) {
  const { tool, name, icon, label, status, linkedAt } = account
  const [asking, setAsking] = useState(false)

  async function remove(): Promise<Notice | undefined> {
    const answer = await ask<{ revoked: boolean; manageUrl: string }>('DELETE', `/api/tool-accounts/${tool}`)
    if (answer.result !== 'ok' && answer.result !== 'not_found') return { ok: false, text: explainTool(answer.result, name) }
    const elsewhere = answer.result === 'ok' && !answer.data.revoked && answer.data.manageUrl
    await onRemoved({
      ok: !elsewhere,
      text: elsewhere ? (
        <>
          Regissia n’a plus accès à votre compte {name}. L’autorisation reste inscrite chez {name} :{' '}
          <a href={elsewhere} target="_blank" rel="noreferrer">
            l’annuler là-bas (nouvel onglet)
          </a>
          .
        </>
      ) : (
        `Votre compte ${name} n’est plus relié.`
      ),
    })
    document.getElementById('comptes-relies')?.focus()
    return undefined
  }

  return (
    <>
      <p className="with-icon">
        <AiIcon app={name} icon={icon} />
        <span>
          <strong>{name}</strong>
          {label && <span className="hint block">{label}</span>}
        </span>
      </p>
      <p>
        <span className={`run-status run-${status === 'linked' ? 'done' : 'failed'}`}>
          {status === 'linked' ? 'Relié' : 'À relier de nouveau'}
        </span>{' '}
        <span className="hint">le {new Date(linkedAt).toLocaleDateString('fr-FR', { dateStyle: 'long' })}</span>
      </p>
      {asking ? (
        <>
          <SubmitForm submitLabel="Retirer ce compte" sendingLabel="Retrait…" danger onSubmit={remove}>
            <p>Retirer votre compte {name} ? Vos assistants ne pourront plus l’utiliser. Un travail en cours continuera sans lui.</p>
          </SubmitForm>
          <button type="button" className="link-button" onClick={() => setAsking(false)}>
            Garder ce compte
          </button>
        </>
      ) : (
        <div className="panel-links">
          {status === 'to_relink' && canLink && <LinkAccount tool={tool} name={name} again />}
          <button type="button" className="link-button" onClick={() => setAsking(true)}>
            Retirer{' '}<span className="visually-hidden">le compte {name}</span>
          </button>
        </div>
      )}
    </>
  )
}
