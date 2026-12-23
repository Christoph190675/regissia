import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import agentInvoices from '../assets/agent-factures.svg'
import agentMail from '../assets/agent-mail.svg'
import agentSocial from '../assets/agent-social.svg'

const images = { mail: agentMail, invoices: agentInvoices, social: agentSocial }

type PageCardProps = {
  title: string
  agents?: (keyof typeof images)[]
  /** Occupe toute la fenêtre sous l'en-tête. */
  full?: boolean
  children: ReactNode
}

/** Titre de la page dans l'onglet et pour les lecteurs d'écran. À poser sur un titre avec `tabIndex={-1}`. */
export function usePageHeading(title: string) {
  const heading = useRef<HTMLHeadingElement>(null)
  const shownTitle = useRef(title)
  // « default » : première page ouverte. Le navigateur l'annonce déjà lui-même.
  const { key } = useLocation()
  const [cameFromLink] = useState(key !== 'default')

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
  return heading
}

export function PageCard({ title, agents = [], full = false, children }: PageCardProps) {
  const heading = usePageHeading(title)
  return (
    <>
      {agents.length > 0 && (
        <div className="agents" aria-hidden="true">
          {agents.map((agent) => (
            <img key={agent} src={images[agent]} alt="" />
          ))}
        </div>
      )}
      <section className={full ? 'card card-full' : 'card'}>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </section>
    </>
  )
}
