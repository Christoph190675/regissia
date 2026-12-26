import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import assistantInvoices from '../assets/assistant-factures.svg'
import assistantMail from '../assets/assistant-mail.svg'
import assistantSocial from '../assets/assistant-social.svg'

const images = { mail: assistantMail, invoices: assistantInvoices, social: assistantSocial }

type PageCardProps = {
  title: string
  assistants?: (keyof typeof images)[]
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

export function PageCard({ title, assistants = [], full = false, children }: PageCardProps) {
  const heading = usePageHeading(title)
  return (
    <>
      {assistants.length > 0 && (
        <div className="assistants" aria-hidden="true">
          {assistants.map((assistant) => (
            <img key={assistant} src={images[assistant]} alt="" />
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
