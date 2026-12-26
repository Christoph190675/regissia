import { useEffect, useRef, type ReactNode } from 'react'

type PanelProps = {
  title: string
  /** Quand aucun autre titre n'est affiché au-dessus. */
  main?: boolean | undefined
  onCancel: () => void
  onBack?: (() => void) | undefined
  children: ReactNode
}

/** Place le curseur dans le formulaire dès qu'il s'ouvre, et ajoute « Annuler ». */
export function Panel({ title, main, onCancel, onBack, children }: PanelProps) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    container.current?.querySelector<HTMLElement>('input, textarea, select, [tabindex]')?.focus()
  }, [])
  const Title = main ? 'h2' : 'h3'
  return (
    <div ref={container}>
      <Title>{title}</Title>
      {children}
      <div className="panel-links">
        {onBack && (
          <button type="button" className="link-button" onClick={onBack}>
            Retour
          </button>
        )}
        <button type="button" className="link-button" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  )
}
