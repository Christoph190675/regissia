import { cleanText } from './context.ts'

/** Questions de la mission, dans l'ordre, avec le titre qu'elles prennent dans le texte. */
const titles = {
  when: 'Quand utiliser cet assistant',
  task: 'Ce qu’il faut faire',
  result: 'Le résultat attendu et comment le choisir',
  sources: 'Où chercher les informations',
  storage: 'Où ranger les résultats',
  delivery: 'Ce qui est remis à la fin',
}

export type MissionQuestion = keyof typeof titles
export const MISSION_QUESTIONS = Object.keys(titles) as MissionQuestion[]
export type MissionAnswers = Record<MissionQuestion, string>

export const cleanMissionAnswers = (answers: MissionAnswers) =>
  Object.fromEntries(
    MISSION_QUESTIONS.map((question) => [question, cleanText(answers[question])]),
  ) as MissionAnswers

export const isComplete = (answers: MissionAnswers) =>
  MISSION_QUESTIONS.every((question) => answers[question] !== '')

/** Place les réponses, telles quelles, sous le titre de leur question. */
export const composeMission = (answers: MissionAnswers) =>
  MISSION_QUESTIONS.map((question) => `${titles[question]} :\n${answers[question]}`).join('\n\n')
