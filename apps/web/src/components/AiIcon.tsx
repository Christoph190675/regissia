type AiIconProps = {
  app: string
  /** Texte d'une image SVG, ou rien : l'initiale de l'IA la remplace. */
  icon: string | null | undefined
}

/**
 * Icône d'une IA, à côté de son nom ou de celui de son connecteur. Celle d'un composant installé n'est
 * pas relue : une balise img n'exécute aucun code et ne charge rien d'extérieur.
 */
export function AiIcon({ app, icon }: AiIconProps) {
  if (!icon) {
    return (
      <span className="ai-icon ai-initial" aria-hidden="true">
        {[...app][0]?.toUpperCase()}
      </span>
    )
  }
  return <img className="ai-icon" src={`data:image/svg+xml,${encodeURIComponent(icon)}`} alt="" />
}
