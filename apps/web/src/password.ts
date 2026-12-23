const MIN_LENGTH = 15
const MAX_LENGTH = 128

export const PASSWORD_HINT = `${MIN_LENGTH} caractères minimum. Une phrase facile à retenir convient très bien.`
export const PASSWORD_LEAKED =
  'Ce mot de passe figure dans une fuite de données connue. Choisissez-en un autre.'

/** Explique ce qui manque, ou rien si le mot de passe convient. */
export function passwordProblem(password: string): string | undefined {
  if (!password) return 'Choisissez un mot de passe.'
  const missing = MIN_LENGTH - password.length
  if (missing > 0) {
    return `Il manque ${missing} caractère${missing > 1 ? 's' : ''}. Ajoutez un mot ou deux.`
  }
  if (password.length > MAX_LENGTH) return `Choisissez ${MAX_LENGTH} caractères au maximum.`
  return undefined
}
