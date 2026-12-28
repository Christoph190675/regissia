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
    .replace(/[. ]+$/, '')
  const [base, extension] = splitExtension(clean)
  const short = [...base].slice(0, MAX_LENGTH - extension.length).join('').replace(/[. ]+$/, '')
  return short + extension || 'Sans nom'
}

/** Premier nom libre : « devis.pdf », puis « devis (2).pdf ». */
export function freeName(name: string, taken: string[]): string {
  const [base, extension] = splitExtension(name)
  let free = name
  for (let count = 2; taken.some((other) => sameName(other, free)); count++) free = `${base} (${count})${extension}`
  return free
}

function splitExtension(name: string): [string, string] {
  const extension = /(?<=.)\.[^. ]{1,10}$/.exec(name)?.[0] ?? ''
  return [name.slice(0, name.length - extension.length), extension]
}

/** Windows et macOS ne distinguent ni les majuscules, ni les deux écritures d'un accent. */
export const sameName = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase()
