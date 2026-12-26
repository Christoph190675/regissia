import { createHash } from 'node:crypto'
import { strToU8, zipSync } from 'fflate'

export type SkillSource = {
  id: string
  name: string
  description: string
  when: string
  /** Contexte de l'espace, vide s'il n'en a pas. */
  context: string
  mission: string
}
export type Skill = { name: string; content: string }

const MAX_NAME = 64
const RESERVED = /claude|anthropic/g

/**
 * Nom accepté par les IA : minuscules sans accent, chiffres et tirets. Les mots réservés sont
 * retirés jusqu'au dernier, car en retirer un peut en former un autre.
 */
export function skillName({ id, name }: Pick<SkillSource, 'id' | 'name'>, maxLength = MAX_NAME): string {
  let slug = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .replace(/[^a-z0-9]+/g, '-')
  for (let previous = ''; previous !== slug; ) {
    previous = slug
    slug = slug.replace(RESERVED, '').replace(/-+/g, '-')
  }
  slug = slug.replace(/^-/, '').slice(0, maxLength).replace(/-$/, '')
  return slug || `assistant-${suffixOf(id)}`
}

/** Nom d'un assistant envoyé : deux assistants homonymes ne doivent pas se confondre chez le fournisseur. */
export const uploadName = (source: Pick<SkillSource, 'id' | 'name'>) =>
  `${skillName(source, MAX_NAME - 9)}-${suffixOf(source.id)}`

// La fin de l'identifiant est aléatoire, alors que son début est une date.
const suffixOf = (id: string) => id.slice(-8)

/** Contenu du fichier SKILL.md, au format ouvert décrit sur https://agentskills.io/specification. */
export function buildSkill(source: SkillSource, name = skillName(source)): Skill {
  const end = /[.!?…]$/.test(source.description) ? '' : '.'
  const description = oneLine(`${source.description}${end} Quand l’utiliser : ${source.when}`)
  const content = [
    '---',
    `name: ${name}`,
    // Une chaîne JSON est aussi une chaîne YAML : aucun caractère ne peut casser l'en-tête.
    `description: ${JSON.stringify(description)}`,
    '---',
    '',
    `# ${source.name}`,
    ...(source.context ? ['', '## Contexte', '', source.context] : []),
    '',
    '## Mission',
    '',
    source.mission,
    '',
  ].join('\n')
  return { name, content }
}

/** Les IA refusent les balises dans la description. */
const oneLine = (text: string) =>
  text.replace(/\s+/g, ' ').trim().replaceAll('<', '‹').replaceAll('>', '›')

export const fingerprintOf = ({ content }: Skill) => createHash('sha256').update(content).digest('hex')

/** ZIP dont le dossier porte le nom du skill, comme Claude l'exige. */
export const zipSkill = ({ name, content }: Skill) =>
  Buffer.from(zipSync({ [`${name}/SKILL.md`]: strToU8(content) }))
