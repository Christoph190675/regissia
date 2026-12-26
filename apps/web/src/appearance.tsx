import type { CSSProperties, ReactNode } from 'react'

export type Appearance = { description: string; icon: string; color: string }

// Les mêmes noms sont acceptés par le backend (apps/api/src/workspace-routes.ts).
export const icons: Record<string, { label: string; drawing: ReactNode }> = {
  folder: { label: 'Dossier', drawing: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /> },
  home: { label: 'Maison', drawing: <path d="m3 11 9-7 9 7M5 10v10h14V10M10 20v-6h4v6" /> },
  heart: { label: 'Cœur', drawing: <path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11-8.5 11z" /> },
  briefcase: {
    label: 'Mallette',
    drawing: <path d="M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM9 8V5h6v3M3 13h18" />,
  },
  camera: {
    label: 'Caméra',
    drawing: <path d="M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM16 11l6-3v8l-6-3" />,
  },
  calendar: {
    label: 'Agenda',
    drawing: <path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4" />,
  },
  chat: { label: 'Message', drawing: <path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /> },
  cart: {
    label: 'Panier',
    drawing: (
      <>
        <path d="M2 4h3l2.5 11h11L21 7H6" />
        <circle cx="9" cy="19.5" r="1.5" />
        <circle cx="17" cy="19.5" r="1.5" />
      </>
    ),
  },
  book: { label: 'Livre', drawing: <path d="M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14" /> },
  chart: { label: 'Graphique', drawing: <path d="M4 4v16h16M9 16v-5M13 16V7M17 16v-3" /> },
  leaf: { label: 'Feuille', drawing: <path d="M5 19C3 9 10 4 20 4c0 10-5 17-15 15zM5 19l8-8" /> },
  star: { label: 'Étoile', drawing: <path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" /> },
}

/** Teintes assez foncées pour porter un texte blanc. */
export const colors: Record<string, { label: string; tone: string }> = {
  plum: { label: 'Prune', tone: '#5c1a4e' },
  raspberry: { label: 'Framboise', tone: '#ad2359' },
  brick: { label: 'Brique', tone: '#b03a1c' },
  ochre: { label: 'Ocre', tone: '#855700' },
  green: { label: 'Vert', tone: '#1f6b45' },
  teal: { label: 'Canard', tone: '#0f6670' },
  blue: { label: 'Bleu', tone: '#2457a6' },
  violet: { label: 'Violet', tone: '#6541b0' },
  slate: { label: 'Ardoise', tone: '#4a5568' },
}

export const descriptionIdeas = [
  'Suivi des clients et des devis',
  'Organisation de la maison',
  'Préparation des publications',
]

/** Proposition d'office : comme l'espace parent, ou à la racine une couleur différente à chaque fois. */
export function proposeAppearance(parent: Appearance | undefined, spacesAtRoot: number): Appearance {
  if (parent) return { description: '', icon: parent.icon, color: parent.color }
  const names = Object.keys(colors)
  return { description: '', icon: 'folder', color: names[(spacesAtRoot + 1) % names.length]! }
}

export const toneOf = (color: string) => ({ '--tone': (colors[color] ?? colors.plum!).tone }) as CSSProperties

/** Dessin d'un espace. Le nom, toujours écrit à côté, suffit aux lecteurs d'écran. */
export function SpaceIcon({ icon, color }: { icon: string; color?: string }) {
  return (
    <span className={color ? 'space-icon space-icon-tone' : 'space-icon'} style={color ? toneOf(color) : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {(icons[icon] ?? icons.folder!).drawing}
      </svg>
    </span>
  )
}
