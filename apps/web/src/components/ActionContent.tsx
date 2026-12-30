/** Caractères invisibles qui changent le sens de lecture ou cachent du texte. */
const HIDDEN = /[\u202A-\u202E\u2066-\u2069\u{E0000}-\u{E007F}]/gu

/** Tout le contenu d'une modification, en simple texte. */
export function ActionContent({ content }: { content: Record<string, unknown> }) {
  const parts = Object.entries(content)
  if (parts.length === 0) return <p>Aucun autre détail.</p>
  return (
    <dl className="action-content">
      {parts.map(([name, value]) => (
        <div key={name}>
          <dt>{show(name)}</dt>
          <dd>{show(typeof value === 'string' ? value : JSON.stringify(value, null, 2))}</dd>
        </div>
      ))}
    </dl>
  )
}

const show = (text: string) => text.replace(HIDDEN, '�')
