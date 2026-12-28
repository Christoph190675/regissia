import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

type InfoTipProps = {
  /** Question à laquelle répond l'explication, lue par les lecteurs d'écran. */
  label: string
  children: ReactNode
}

/** Icône « information ». L'explication s'affiche au survol, au clavier ou d'un appui sur un écran tactile. */
export function InfoTip({ label, children }: InfoTipProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = ({ key }: KeyboardEvent) => key === 'Escape' && setOpen(false)
    // Certains navigateurs ne placent pas le clavier sur un bouton touché : quitter le bouton ne suffit pas.
    const onPress = ({ target }: Event) => !area.current?.contains(target as Node) && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPress)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPress)
    }
  }, [open])

  return (
    <div
      className="info-tip"
      ref={area}
      onPointerEnter={({ pointerType }) => pointerType !== 'touch' && setOpen(true)}
      onPointerLeave={({ pointerType }) => pointerType !== 'touch' && setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 7.5v.01" />
        </svg>
      </button>
      <div id={id} role="tooltip" className="info-bubble" hidden={!open}>
        {children}
      </div>
    </div>
  )
}
