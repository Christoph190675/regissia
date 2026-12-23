import { useEffect, type ReactNode } from 'react'
import agentInvoices from '../assets/agent-factures.svg'
import agentMail from '../assets/agent-mail.svg'
import agentSocial from '../assets/agent-social.svg'

const images = { mail: agentMail, invoices: agentInvoices, social: agentSocial }

type PageCardProps = {
  title: string
  agents?: (keyof typeof images)[]
  children: ReactNode
}

export function PageCard({ title, agents = [], children }: PageCardProps) {
  useEffect(() => {
    document.title = `${title} | Regissia`
  }, [title])

  return (
    <>
      {agents.length > 0 && (
        <div className="agents" aria-hidden="true">
          {agents.map((agent) => (
            <img key={agent} src={images[agent]} alt="" />
          ))}
        </div>
      )}
      <section className="card">
        <h1>{title}</h1>
        {children}
      </section>
    </>
  )
}
