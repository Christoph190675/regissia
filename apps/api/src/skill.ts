import { createHash } from 'node:crypto'
import { strToU8, zipSync } from 'fflate'

/** Textes d'une compétence. Les trois derniers peuvent manquer si elle vient d'une ancienne mission. */
export type CompetenceTexts = {
  name: string
  /** Quand l'utiliser. */
  description: string
  activity: string
  audience: string
  checks: string
  limits: string
}
export type AssistantSource = {
  id: string
  name: string
  description: string
  /** Contexte de l'espace, vide s'il n'en a pas. */
  context: string
  competences: CompetenceTexts[]
  /** Applications que l'assistant peut utiliser, avec ce qu'il a le droit d'y faire. */
  tools: { name: string; mode: 'read' | 'approve' }[]
}
type Named = { id: string; name: string }

/** Skill prêt à être remis à une IA : SKILL.md d'abord, puis les fichiers qu'il cite. */
export type Skill = { name: string; files: { path: string; content: string }[] }

const MAX_NAME = 64
const MAX_DESCRIPTION = 1_024
const RESERVED = /claude|anthropic/g

/**
 * Nom accepté par les IA : minuscules sans accent, chiffres et tirets. Les mots réservés sont
 * retirés jusqu'au dernier, car en retirer un peut en former un autre.
 */
function slugOf(name: string, maxLength: number): string {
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
  return slug.replace(/^-/, '').slice(0, maxLength).replace(/-$/, '')
}

const nameOf = ({ id, name }: Named, prefix: string, maxLength = MAX_NAME) =>
  slugOf(name, maxLength) || `${prefix}-${suffixOf(id)}`

export const assistantSkillName = (source: Named) => nameOf(source, 'assistant')
export const competenceSkillName = (source: Named) => nameOf(source, 'competence')

/** Nom d'un assistant envoyé : deux assistants homonymes ne doivent pas se confondre chez le fournisseur. */
export const uploadName = (source: Named) =>
  `${nameOf(source, 'assistant', MAX_NAME - 9)}-${suffixOf(source.id)}`

// La fin de l'identifiant est aléatoire, alors que son début est une date.
const suffixOf = (id: string) => id.slice(-8)

/** Consignes d'une compétence, telles que l'IA les lit et que la personne les copie. */
export function composeCompetence({ name, description, activity, audience, checks, limits }: CompetenceTexts): string {
  const sections = [
    ['Quand l’utiliser', description],
    ['Activité', activity],
    ['Destinataires', audience],
    ['Vérifications', checks],
    ['Limites', limits],
  ]
  return [`# ${name}`, ...sections.flatMap(([title, text]) => (text ? [`## ${title}`, text] : []))].join('\n\n') + '\n'
}

/** Skill d'une seule compétence, au format ouvert décrit sur https://agentskills.io/specification. */
export function buildCompetenceSkill(source: CompetenceTexts & { id: string }): Skill {
  const name = competenceSkillName(source)
  const content = withHeader(name, oneLine(source.description), composeCompetence(source))
  return { name, files: [{ path: 'SKILL.md', content }] }
}

/** Skill d'un assistant : SKILL.md présente ses compétences, et chacune a son propre fichier. */
export function buildAssistantSkill(source: AssistantSource, name = assistantSkillName(source)): Skill {
  const taken = new Set<string>()
  const competences = source.competences.map((competence) => ({
    ...competence,
    path: `competences/${freeName(slugOf(competence.name, MAX_NAME) || 'competence', taken)}.md`,
  }))
  const text = [
    `# ${source.name}`,
    source.description,
    ...(source.context ? ['## Contexte', source.context] : []),
    '## Compétences',
    'Choisis les compétences utiles à la demande et lis leur fichier en entier avant de commencer. Suis ses consignes.',
    ...competences.flatMap(({ name, description, path }) => [`### ${name}`, `Fichier : [${path}](${path})`, description]),
    ...describeTools(source.tools),
  ].join('\n\n')
  return {
    name,
    files: [
      { path: 'SKILL.md', content: withHeader(name, describe(source), `${text}\n`) },
      ...competences.map((competence) => ({ path: competence.path, content: composeCompetence(competence) })),
    ],
  }
}

/** Rien si l'assistant n'a pas d'outil : son contenu reste alors le même qu'avant les outils. */
const describeTools = (tools: AssistantSource['tools']) =>
  tools.length === 0
    ? []
    : [
        '## Outils',
        'Cet assistant se sert des applications ci-dessous. Si l’une d’elles n’est pas disponible, fais sans et dis-le dans ta réponse.',
        tools
          .map(({ name, mode }) =>
            mode === 'read'
              ? `- ${name} : consulter seulement, ne rien modifier.`
              : `- ${name} : consulter, et modifier seulement avec l’accord de la personne, demandé avant chaque modification.`,
          )
          .join('\n'),
      ]

// Une chaîne JSON est aussi une chaîne YAML : aucun caractère ne peut casser l'en-tête.
const withHeader = (name: string, description: string, text: string) =>
  `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${text}`

/** Les IA choisissent un skill d'après ce texte. S'il est trop long, chaque compétence en garde une part égale. */
function describe({ description, competences }: AssistantSource): string {
  const start = `${sentence(oneLine(description))} Quand l’utiliser : `
  const uses = competences.map((competence) => oneLine(competence.description))
  const full = start + uses.join(' ; ')
  if (full.length <= MAX_DESCRIPTION) return full
  const share = Math.floor((MAX_DESCRIPTION - start.length) / uses.length) - ' ; '.length
  return start + uses.map((use) => shorten(use, share)).join(' ; ')
}

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

/** Coupe un texte sans laisser la moitié d'un caractère. */
const shorten = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…`

/** Les IA refusent les balises dans la description. */
const oneLine = (text: string) =>
  text.replace(/\s+/g, ' ').trim().replaceAll('<', '‹').replaceAll('>', '›')

function freeName(name: string, taken: Set<string>): string {
  let free = name
  for (let copy = 2; taken.has(free); copy++) free = `${name}-${copy}`
  taken.add(free)
  return free
}

export const fingerprintOf = ({ files }: Skill) => createHash('sha256').update(JSON.stringify(files)).digest('hex')

/** Tout le skill dans un seul texte, pour les composants installés, qui n'en reçoivent qu'un. */
export const asOneText = ({ files: [main, ...others] }: Skill) =>
  [main!.content, ...others.map(({ path, content }) => `---\n\nFichier ${path} :\n\n${content}`)].join('\n')

/** ZIP dont le dossier porte le nom du skill, comme Claude l'exige. */
export const zipSkill = ({ name, files }: Skill) =>
  Buffer.from(zipSync(Object.fromEntries(files.map(({ path, content }) => [`${name}/${path}`, strToU8(content)]))))
