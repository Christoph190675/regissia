import { useEffect, useState } from 'react'
import agentInvoices from '../assets/agent-factures.svg'
import agentMail from '../assets/agent-mail.svg'
import agentSocial from '../assets/agent-social.svg'

type ServerState = 'loading' | 'ready' | 'unavailable'

const messages: Record<ServerState, string> = {
  loading: 'Vérification du serveur…',
  ready: 'Le serveur et la base de données répondent.',
  unavailable: 'Le serveur ou la base de données ne répond pas.',
}

export function HomePage() {
  const [state, setState] = useState<ServerState>('loading')

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/health', { signal: controller.signal })
      .then((response) => setState(response.ok ? 'ready' : 'unavailable'))
      .catch(() => {
        if (!controller.signal.aborted) setState('unavailable')
      })
    return () => controller.abort()
  }, [])

  return (
    <>
      <div className="agents" aria-hidden="true">
        <img src={agentMail} alt="" />
        <img src={agentInvoices} alt="" />
        <img src={agentSocial} alt="" />
      </div>
      <section className="card">
        <h1>La scène est prête</h1>
        <p>La création de compte et la connexion arrivent bientôt.</p>
        <p className={`status status-${state}`} role="status">
          {messages[state]}
        </p>
      </section>
    </>
  )
}
