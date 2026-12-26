/** Questions du contexte, dans l'ordre, avec le titre qu'elles prennent dans le texte. */
const titles = {
  identity: 'Qui je suis et ce que je fais',
  audience: 'Pour qui je travaille',
  priority: 'Ce qui compte le plus pour moi',
}

export type Question = keyof typeof titles
export const QUESTIONS = Object.keys(titles) as Question[]
/** Réponses propres à un espace, vides quand il n'ajoute rien. */
export type Answers = Record<Question, string>
export type Inherited = Record<Question, { id: string; name: string; answer: string }[]>

export const cleanAnswers = (answers: Answers): Answers => ({
  identity: cleanText(answers.identity),
  audience: cleanText(answers.audience),
  priority: cleanText(answers.priority),
})

export const cleanText = (text: string) => text.replace(/\r\n?/g, '\n').trim().normalize('NFC')

/** Réponses des espaces parents, donnés de la racine au plus proche. */
export function inheritedFrom(parents: { id: string; name: string; answers: Answers }[]): Inherited {
  const given = (question: Question) =>
    parents
      .map(({ id, name, answers }) => ({ id, name, answer: answers[question] }))
      .filter(({ answer }) => answer !== '')
  return { identity: given('identity'), audience: given('audience'), priority: given('priority') }
}

/** Place les réponses, telles quelles, sous le titre de leur question. Une question sans réponse n'apparaît pas. */
export function compose(inherited: Inherited, own: Answers): { text: string; complete: boolean } {
  const sections = QUESTIONS.flatMap((question) => {
    const lines = [...inherited[question].map(({ answer }) => answer), own[question]].filter(Boolean)
    return lines.length > 0 ? [`${titles[question]} :\n${lines.join('\n')}`] : []
  })
  return { text: sections.join('\n\n'), complete: sections.length === QUESTIONS.length }
}
