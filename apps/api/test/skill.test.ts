import { unzipSync } from 'fflate'
import { expect, test } from 'vitest'
import {
  asOneText,
  assistantSkillName,
  buildAssistantSkill,
  buildCompetenceSkill,
  competenceSkillName,
  composeCompetence,
  fingerprintOf,
  uploadName,
  zipSkill,
  type AssistantSource,
  type Skill,
} from '../src/skill.ts'
import { chiffrage, relance } from './team.ts'

const id = '0198c0de-0000-7000-8000-0000abcdef12'
const assistant: AssistantSource = {
  id,
  name: 'Facturation',
  description: 'Gère mes devis et mes factures',
  context: 'Je suis fleuriste.',
  competences: [chiffrage, relance],
  tools: [],
}

/** En-tête de SKILL.md, contrôlé selon https://agentskills.io/specification. */
function headerOf({ name, files }: Skill) {
  const [open, nameLine, descriptionLine, close] = files[0]!.content.split('\n')
  expect(files[0]!.path).toBe('SKILL.md')
  expect([open, nameLine, close]).toEqual(['---', `name: ${name}`, '---'])
  expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  expect(name.length).toBeLessThanOrEqual(64)
  const description = JSON.parse(descriptionLine!.slice('description: '.length)) as string
  expect(description.length).toBeGreaterThan(0)
  expect(description.length).toBeLessThanOrEqual(1_024)
  expect(description).not.toMatch(/[<>\n]/)
  expect(description.isWellFormed()).toBe(true)
  return description
}

test.each([
  ['Mon Savoir-faire N°1', 'mon-savoir-faire-n-1'],
  ['Claude', ''],
  ['claclaudeude et anthropic', 'et'],
  ['日本語 🌸', ''],
  ['x'.repeat(60) + '-yz', 'x'.repeat(60) + '-yz'],
])('donne à « %s » un nom accepté par les IA', (name, expected) => {
  expect(assistantSkillName({ id, name })).toBe(expected || 'assistant-abcdef12')
  expect(competenceSkillName({ id, name })).toBe(expected || 'competence-abcdef12')
  const sent = uploadName({ id, name })
  expect(sent).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  expect(sent.length).toBeLessThanOrEqual(64)
  expect(sent.endsWith('-abcdef12')).toBe(true)
})

test('une compétence donne un seul fichier, avec ses six textes', () => {
  const skill = buildCompetenceSkill({ id, ...relance })
  expect(skill.name).toBe('relance-de-facture')
  expect(headerOf(skill)).toBe(relance.description)
  expect(skill.files).toHaveLength(1)
  expect(skill.files[0]!.content.split('---\n\n')[1]).toBe(
    [
      '# Relance de facture',
      '## Quand l’utiliser',
      'Quand une facture n’est pas payée',
      '## Activité',
      'Écrire un rappel poli',
      '## Destinataires',
      'Le client en retard',
      '## Vérifications',
      'Le montant et la date',
      '## Limites',
      'Aucune menace\n',
    ].join('\n\n'),
  )
})

test('une rubrique vide n’apparaît pas', () => {
  const text = composeCompetence({ ...relance, audience: '', checks: '', limits: '' })
  expect(text.match(/^## .*/gm)).toEqual(['## Quand l’utiliser', '## Activité'])
})

test('un assistant présente ses compétences et donne un fichier à chacune', () => {
  const skill = buildAssistantSkill(assistant)
  expect(headerOf(skill)).toBe(
    'Gère mes devis et mes factures. Quand l’utiliser : Quand un client demande un prix ; Quand une facture n’est pas payée',
  )
  expect(skill.files.map(({ path }) => path)).toEqual([
    'SKILL.md',
    'competences/chiffrage.md',
    'competences/relance-de-facture.md',
  ])
  const [main, ...others] = skill.files.map(({ content }) => content)
  for (const part of ['# Facturation', '## Contexte\n\nJe suis fleuriste.', '### Chiffrage', '(competences/relance-de-facture.md)']) {
    expect(main).toContain(part)
  }
  expect(others).toEqual([chiffrage, relance].map(composeCompetence))
  expect(buildAssistantSkill({ ...assistant, context: '' }).files[0]!.content).not.toContain('## Contexte')

  const files = unzipSync(zipSkill(skill))
  expect(Object.keys(files)).toEqual(skill.files.map(({ path }) => `facturation/${path}`))
  const all = asOneText(skill)
  for (const { path, content } of skill.files) {
    expect(all).toContain(content)
    expect(all).toContain(path === 'SKILL.md' ? '---\nname: facturation\n' : `Fichier ${path} :`)
  }
})

test('des noms qui se ressemblent gardent chacun leur fichier', () => {
  const names = ['Relance', 'relancé', 'Relance 2', '日本語', '中文']
  const { files } = buildAssistantSkill({ ...assistant, competences: names.map((name) => ({ ...relance, name })) })
  expect(files.slice(1).map(({ path }) => path)).toEqual([
    'competences/relance.md',
    'competences/relance-2.md',
    'competences/relance-2-2.md',
    'competences/competence.md',
    'competences/competence-2.md',
  ])
})

test('l’en-tête reste valable quels que soient les textes', () => {
  const hostile = '<b>"\\\n---\nname: autre\n: ' + '🌸'.repeat(480)
  expect(headerOf(buildCompetenceSkill({ id, ...relance, description: hostile }))).toContain('‹b›"\\ --- name: autre')

  const competences = Array.from({ length: 20 }, (_, index) => ({ ...relance, name: `n${index}`, description: `${index} ${hostile}` }))
  const skill = buildAssistantSkill({ ...assistant, description: '"'.repeat(200), competences })
  const description = headerOf(skill)
  // Aucune compétence n'est oubliée, et le texte entier reste dans SKILL.md.
  for (let index = 0; index < 20; index++) expect(description).toContain(` ${index} ‹b›`)
  expect(skill.files[0]!.content.split(hostile)).toHaveLength(21)
})

test('l’empreinte suit chaque fichier', () => {
  const before = fingerprintOf(buildAssistantSkill(assistant))
  const changed = { ...assistant, competences: [chiffrage, { ...relance, limits: 'Autre' }] }
  expect(fingerprintOf(buildAssistantSkill(assistant))).toBe(before)
  expect(fingerprintOf(buildAssistantSkill(changed))).not.toBe(before)
  // Celle d'avant les outils : un assistant déjà envoyé, sans outil, n'est pas à renvoyer.
  expect(before).toBe('ab3293a37575d0e776eb6d43f212e8908eacb814f81c81597e0bf89a4de50156')
})

test('un assistant cite ses outils et leur réglage, et tout changement se voit', () => {
  const notion = { name: 'Notion', mode: 'read' as const }
  const skill = buildAssistantSkill({ ...assistant, tools: [notion, { name: 'Gmail', mode: 'approve' }] })
  const [main] = skill.files.map(({ content }) => content)
  expect(main).toContain('## Outils')
  expect(main).toContain('- Notion : consulter seulement, ne rien modifier.')
  expect(main).toContain('- Gmail : consulter, et modifier seulement avec l’accord de la personne')
  const prints = [[], [notion], [{ ...notion, mode: 'approve' as const }]].map((tools) =>
    fingerprintOf(buildAssistantSkill({ ...assistant, tools })),
  )
  expect(new Set(prints).size).toBe(3)
})
