import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import agentInvoices from '../assets/agent-factures.svg'
import agentMail from '../assets/agent-mail.svg'
import agentSocial from '../assets/agent-social.svg'

const images = { mail: agentMail, invoices: agentInvoices, social: agentSocial }

type PageCardProps = {
  title: string
  agents?: (keyof typeof images)[]
  wide?: boolean
  children: ReactNode
}

export function PageCard({ title, agents = [], wide = false, children }: PageCardProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const shownTitle = useRef(title)
  // « default » : première page ouverte. Le navigateur l'annonce déjà lui-même.
  const cameFromLink = useLocation().key !== 'default'

  // Sans rechargement, un lecteur d'écran ne sait pas que la page a changé :
  // on le place sur le nouveau titre.
  useEffect(() => {
    document.title = `${title} | Regissia`
    if (cameFromLink || shownTitle.current !== title) {
      window.scrollTo(0, 0)
      heading.current?.focus({ preventScroll: true })
    }
    shownTitle.current = title
  }, [title, cameFromLink])

  return (
    <>
      {agents.length > 0 && (
        <div className="agents" aria-hidden="true">
          {agents.map((agent) => (
            <img key={agent} src={images[agent]} alt="" />
          ))}
        </div>
      )}
      <section className={wide ? 'card card-wide' : 'card'}>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </section>
    </>
  )
}
