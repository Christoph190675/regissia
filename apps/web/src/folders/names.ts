const MAX_LENGTH = 100
// Windows réserve ces noms, avec ou sans extension.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i

/** Nom accepté par Windows, macOS et Linux, au plus près de celui d'origine. */
export function safeName(name: string): string {
  const clean = name
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '-')
    .trim()
    .replace(RESERVED, '$1-')
  const short = [...clean].slice(0, MAX_LENGTH).join('').replace(/[. ]+$/, '')
  return short || 'Sans nom'
}

/** Windows et macOS ne distinguent ni les majuscules, ni les deux écritures d'un accent. */
export const sameName = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase()
