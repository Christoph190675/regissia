import { useEffect, useState } from 'react'
import { ask } from './api.ts'
import { useSession } from './session.tsx'
import type { Workspace } from './tree.ts'

export type Question = 'identity' | 'audience' | 'priority'
/** Réponses propres à un espace, vides quand il n'ajoute rien. */
export type Answers = Record<Question, string>
export type Inherited = Record<Question, { id: string; name: string; answer: string }[]>

export type SpaceContext = {
  answers: Answers
  /** Réponses des espaces parents, de la racine au plus proche. */
  inherited: Inherited
  instructions: string
  /** Texte généré qui a servi de base à une correction à la main, ou rien. */
  correctedFrom: string | null
  /** Le texte généré a changé depuis la correction. */
  outdated: boolean
  complete: boolean
}

/** `instructions` : texte corrigé à la main, ou rien pour garder le texte généré. */
export type ContextInput = { answers: Answers; instructions: string | null }

export const MAX_ANSWER = 500
export const MAX_INSTRUCTIONS = 20_000

export const questions: { name: Question; label: string; hint: string; examples: string[] }[] = [
  {
    name: 'identity',
    label: 'Qui êtes-vous et que faites-vous ?',
    hint: 'Présentez-vous comme à une personne qui commence à travailler avec vous.',
    examples: ['Une famille', 'Une entreprise de montage vidéo', 'Un secrétariat'],
  },
  {
    name: 'audience',
    label: 'Pour qui travaillez-vous ?',
    hint: 'Votre public, vos clients ou vos proches.',
    examples: ['Des particuliers', 'Des entreprises', 'Mes proches'],
  },
  {
    name: 'priority',
    label: 'Qu’est-ce qui compte le plus pour vous ?',
    hint: 'Les résultats que vous attendez.',
    examples: ['Gagner du temps', 'Répondre vite et poliment', 'Ne rien oublier'],
  },
]

export const noAnswers: Answers = { identity: '', audience: '', priority: '' }
export const nothingInherited: Inherited = { identity: [], audience: [], priority: [] }

/** Ce dont hérite un espace créé dans celui-ci : ce qu'il a reçu, puis ses propres réponses. */
export function inheritedByChild({ id, name }: Workspace, { answers, inherited }: SpaceContext): Inherited {
  const add = (question: Question) => {
    const answer = answers[question]
    return answer ? [...inherited[question], { id, name, answer }] : inherited[question]
  }
  return { identity: add('identity'), audience: add('audience'), priority: add('priority') }
}

export const CONTRADICTION =
  'Cet espace complète des réponses héritées. Relisez le texte : elles peuvent se contredire.'

/** Une réponse ajoutée à une réponse héritée : les deux peuvent se contredire. */
export const mayContradict = (inherited: Inherited, answers: Answers) =>
  questions.some(({ name }) => inherited[name].length > 0 && answers[name].trim() !== '')

/**
 * Contexte de l'espace affiché, relu à chaque fois que la liste des espaces l'est.
 * Rien pendant le chargement, et `failed` si le service ne répond pas.
 */
export function useSpaceContext(id: string | undefined, workspaces: Workspace[], refresh: () => Promise<unknown>) {
  const { reload } = useSession()
  const [loaded, setLoaded] = useState<{ id: string; workspaces: Workspace[]; context?: SpaceContext }>()

  useEffect(() => {
    if (!id) return
    let left = false
    void ask<{ context: SpaceContext }>('GET', `/api/workspaces/${id}/context`).then((answer) => {
      if (left) return
      if (answer.result === 'ok') setLoaded({ id, workspaces, context: answer.data.context })
      else if (answer.result === 'not_found') void refresh()
      else if (answer.result === 'signed_out' || answer.result === 'forbidden') void reload()
      else setLoaded({ id, workspaces })
    })
    return () => {
      left = true
    }
  }, [id, workspaces, refresh, reload])

  if (loaded?.id !== id || loaded?.workspaces !== workspaces) return { context: undefined, failed: false }
  return { context: loaded.context, failed: !loaded.context }
}
