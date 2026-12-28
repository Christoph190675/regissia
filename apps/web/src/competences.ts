import { failureText, type ApiResult } from './api.ts'

export type CompetenceField = 'name' | 'description' | 'activity' | 'audience' | 'checks' | 'limits'
export type CompetenceTexts = Record<CompetenceField, string>

/** Compétence dans une liste. `complete` : faux pour une ancienne mission dont des rubriques sont vides. */
export type CompetenceCard = { id: string; name: string; description: string; complete: boolean }
export type ListedCompetence = CompetenceCard & { assistants: number }
export type Competence = CompetenceTexts & {
  id: string
  complete: boolean
  /** Consignes, telles que l'IA les lit. */
  text: string
  assistants: { id: string; name: string; workspace: { id: string; name: string } }[]
}

export const MAX_COMPETENCES = 20
export const MAX_COMPETENCE_NAME = 60
export const TO_COMPLETE = 'À compléter'

/** Textes demandés après le nom, dans l'ordre. */
export const competenceQuestions: {
  name: Exclude<CompetenceField, 'name'>
  /** Titre de la rubrique une fois remplie. */
  title: string
  label: string
  hint: string
  max: number
  rows: number
  examples: string[]
}[] = [
  {
    name: 'description',
    title: 'Quand l’utiliser',
    label: 'Description : quand utiliser cette compétence ?',
    hint: 'L’IA lit ce texte pour savoir si la compétence convient à votre demande. Soyez précis.',
    max: 1_000,
    rows: 3,
    examples: ['Quand un client demande un prix', 'Quand une facture n’est pas payée', 'Avant une réunion'],
  },
  {
    name: 'activity',
    title: 'Activité',
    label: 'Activité : que faut-il faire ?',
    hint: 'Décrivez le travail étape par étape, comme à une personne qui débute. Un texte court est mieux suivi.',
    max: 20_000,
    rows: 6,
    examples: ['Lire les fichiers joints', 'Préparer un devis en une page', 'Rédiger une réponse polie'],
  },
  {
    name: 'audience',
    title: 'Destinataires',
    label: 'Destinataires : à qui s’adresse le résultat ?',
    hint: 'Les personnes qui le liront, et le ton qui leur convient.',
    max: 2_000,
    rows: 3,
    examples: ['Mes clients, avec un ton chaleureux', 'Moi seulement', 'Mon comptable'],
  },
  {
    name: 'checks',
    title: 'Vérifications',
    label: 'Vérifications : que faut-il contrôler avant de rendre le résultat ?',
    hint: 'Ce que vous vérifieriez vous-même.',
    max: 2_000,
    rows: 3,
    examples: ['Les montants et les dates', 'L’orthographe', 'Chaque information vient de mes documents'],
  },
  {
    name: 'limits',
    title: 'Limites',
    label: 'Limites : que ne faut-il jamais faire ?',
    hint: 'Ce que l’IA doit éviter ou vous demander avant.',
    max: 2_000,
    rows: 3,
    examples: ['Ne rien inventer', 'Ne pas dépasser une page', 'Ne jamais promettre une remise'],
  },
]

export const noTexts: CompetenceTexts = { name: '', description: '', activity: '', audience: '', checks: '', limits: '' }

export const competenceAddress = (id: string) => `/competences/${id}`

export const COMPETENCE_NAME_TAKEN = 'Une compétence de votre organisation porte déjà ce nom.'

export function explainCompetence(result: ApiResult): string {
  switch (result) {
    case 'name_taken':
      return COMPETENCE_NAME_TAKEN
    case 'missing_answer':
      return 'Une rubrique est vide. Remplissez-la pour continuer.'
    case 'too_many_competences':
      return 'Votre organisation a atteint la limite de 500 compétences.'
    case 'not_found':
      return 'Cette compétence n’existe plus. Rechargez la page.'
    default:
      return failureText(result)
  }
}
