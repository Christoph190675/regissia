import { eq } from 'drizzle-orm'
import { unzipSync } from 'fflate'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { MAX_ASSISTANTS } from '../src/assistants.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { buildSkill, skillName, uploadName } from '../src/skill.ts'
import { testConfig, testOptions } from './helpers.ts'
import { answers, clearDatabase, createTeam, devis, type Account } from './team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let app: FastifyInstance
const { headers, createAccount, restrict, call, status, addSpace } = createTeam(() => app, db)
let camille: Account
let space: string

const add = async (change: object = {}, account = camille) =>
  (await call(account, 'POST', `/workspaces/${space}/assistants`, { ...devis, ...change })).body.id as string
const read = async (id: string) => (await call(camille, 'GET', `/assistants/${id}`)).body.assistant

beforeEach(async () => {
  await clearDatabase(db)
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
  camille = await createAccount('camille')
  space = await addSpace(camille)
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

const composed = [
  'Quand utiliser cet assistant :\nQuand un client demande un prix',
  'Ce qu’il faut faire :\nPréparer un devis',
  'Le résultat attendu et comment le choisir :\nUn devis clair et juste',
  'Où chercher les informations :\nMes documents',
  'Où ranger les résultats :\nDans le dossier Devis',
  'Ce qui est remis à la fin :\nUn document à envoyer',
].join('\n\n')

test('compose la mission, crée un assistant et le relit avec le contexte de son espace', async () => {
  const preview = await call(camille, 'POST', '/assistants/mission', { answers })
  expect(preview.body).toEqual({ status: 'ok', mission: composed })
  expect(await db.$count(schema.assistant)).toBe(0)

  const id = await add({ name: ' Devis de mariage ' })
  expect(await read(id)).toEqual({
    id,
    name: 'Devis de mariage',
    description: 'Prépare les devis',
    workspace: { id: space, name: 'Clients' },
    context: { text: expect.stringContaining('Une fleuriste'), complete: true },
    answers,
    mission: composed,
    correctedFrom: null,
    connector: null,
    upload: { state: 'never', uploadedAt: null },
  })
  const list = await call(camille, 'GET', `/workspaces/${space}/assistants`)
  expect(list.body.assistants).toEqual([
    {
      id,
      name: 'Devis de mariage',
      description: 'Prépare les devis',
      connectorName: null,
      app: null,
      icon: null,
      upload: { state: 'never', uploadedAt: null },
    },
  ])
})

test('garde une mission corrigée à la main, et suit le contexte de l’espace', async () => {
  const id = await add({ mission: 'Fais un devis.' })
  expect(await read(id)).toMatchObject({ mission: 'Fais un devis.', correctedFrom: composed, answers })

  // Changer le nom ne touche pas au texte.
  expect(await status(camille, 'PATCH', `/assistants/${id}`, { name: 'Devis' })).toEqual([200, 'ok'])
  expect(await read(id)).toMatchObject({ name: 'Devis', mission: 'Fais un devis.' })

  const changed = { ...answers, task: 'Préparer un devis en une page' }
  await call(camille, 'PATCH', `/assistants/${id}`, { answers: changed, mission: null })
  expect(await read(id)).toMatchObject({ correctedFrom: null, mission: expect.stringContaining('en une page') })

  const own = { identity: 'Une photographe', audience: 'Des mariés', priority: 'Vite' }
  await call(camille, 'PATCH', `/workspaces/${space}`, { context: { answers: own, instructions: null } })
  expect((await read(id)).context.text).toContain('Une photographe')
})

test('refuse une réponse manquante, un nom déjà pris et une saisie invalide', async () => {
  const url = `/workspaces/${space}/assistants`
  const id = await add()
  const blank = { ...answers, storage: ' \n ' }
  expect(await status(camille, 'POST', '/assistants/mission', { answers: blank })).toEqual([422, 'missing_answer'])
  expect(await status(camille, 'POST', url, { ...devis, answers: blank })).toEqual([422, 'missing_answer'])
  expect(await status(camille, 'PATCH', `/assistants/${id}`, { answers: blank, mission: null })).toEqual([422, 'missing_answer'])
  expect(await status(camille, 'POST', url, { ...devis, name: 'DEVIS de mariage' })).toEqual([409, 'name_taken'])
  for (const wrong of [
    { name: ' ' },
    { name: 'x'.repeat(61) },
    { description: '' },
    { description: 'x'.repeat(201) },
    { description: 'a\nb' },
    { answers: { ...answers, when: 'x'.repeat(701) } },
    { answers: { ...answers, task: 'x'.repeat(1_001) } },
    { mission: ' ' },
    { mission: 'x'.repeat(20_001) },
  ]) {
    expect(await status(camille, 'POST', url, { ...devis, ...wrong })).toEqual([400, 'invalid_request'])
  }
  // Les réponses et le texte vont ensemble : l'un sans l'autre se contrediraient.
  expect(await status(camille, 'PATCH', `/assistants/${id}`, { answers })).toEqual([400, 'invalid_request'])
  expect(await db.$count(schema.assistant)).toBe(1)

  // Le même nom reste possible dans un autre espace.
  const other = await addSpace(camille, 'Fournisseurs')
  expect(await status(camille, 'POST', `/workspaces/${other}/assistants`, devis)).toEqual([200, 'ok'])
})

test('limite le nombre d’assistants d’un espace', async () => {
  const id = await add()
  const [row] = await db.select().from(schema.assistant).where(eq(schema.assistant.id, id))
  const { id: _, ...copy } = row!
  const others = Array.from({ length: MAX_ASSISTANTS - 1 }, (_value, index) => ({ ...copy, name: `n${index}` }))
  await db.insert(schema.assistant).values(others)
  const refused = await status(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, name: 'De trop' })
  expect(refused).toEqual([422, 'too_many_assistants'])
})

test('supprimer un espace qui a des assistants demande une confirmation', async () => {
  const id = await add()
  const { body } = await call(camille, 'GET', '/workspaces')
  expect(body.workspaces).toMatchObject([{ id: space, assistants: 1 }])
  expect(await status(camille, 'DELETE', `/workspaces/${space}`)).toEqual([409, 'not_empty'])
  expect(await status(camille, 'DELETE', `/workspaces/${space}?withChildren=true`)).toEqual([200, 'ok'])
  expect(await status(camille, 'GET', `/assistants/${id}`)).toEqual([404, 'not_found'])
})

test('chaque action demande son propre droit', async () => {
  const id = await add()
  const lea = await createAccount('lea')
  const actions: Record<string, [Parameters<typeof call>[1], string, object?][]> = {
    READ: [
      ['GET', `/workspaces/${space}/assistants`],
      ['GET', `/assistants/${id}`],
      ['POST', '/assistants/mission', { answers }],
    ],
    CREATE: [['POST', `/workspaces/${space}/assistants`, { ...devis, name: 'Autre' }]],
    WRITE: [['PATCH', `/assistants/${id}`, { name: 'Renommé' }]],
    EXPORT: [['GET', `/assistants/${id}/skill`]],
    DELETE: [['DELETE', `/assistants/${id}`]],
  }
  for (const [claim, requests] of Object.entries(actions)) {
    const others = Object.keys(actions).filter((name) => name !== claim)
    for (const [method, url, payload] of requests) {
      expect((await call({ cookie: '' }, method, url, payload)).code).toBe(401)
      await restrict(lea, others, camille)
      expect(await status(lea, method, url, payload)).toEqual([403, 'forbidden'])
      await restrict(lea, [claim], camille)
      const response = await app.inject({
        method,
        url: `/api${url}`,
        headers: headers(lea.cookie),
        ...(payload && { payload }),
      })
      expect(response.statusCode).toBe(200)
    }
  }
})

test('une autre organisation ne voit ni ne change rien', async () => {
  const id = await add()
  const hugo = await createAccount('hugo')
  for (const [method, url, payload] of [
    ['GET', `/workspaces/${space}/assistants`],
    ['POST', `/workspaces/${space}/assistants`, devis],
    ['GET', `/assistants/${id}`],
    ['PATCH', `/assistants/${id}`, { name: 'Pris' }],
    ['DELETE', `/assistants/${id}`],
    ['GET', `/assistants/${id}/skill`],
  ] as const) {
    expect(await status(hugo, method, url, payload)).toEqual([404, 'not_found'])
  }
  expect((await read(id)).name).toBe('Devis de mariage')
})

test('télécharge un ZIP au format des skills, avec le contexte et la mission', async () => {
  const id = await add({ name: 'Devis d’été : Élégance & Cœur' })
  const response = await app.inject({ url: `/api/assistants/${id}/skill`, headers: headers(camille.cookie) })
  expect(response.headers['content-disposition']).toBe('attachment; filename="devis-d-ete-elegance-coeur.zip"')
  const files = unzipSync(response.rawPayload)
  expect(Object.keys(files)).toEqual(['devis-d-ete-elegance-coeur/SKILL.md'])
  const content = new TextDecoder().decode(Object.values(files)[0])
  expect(content).toMatch(/^---\nname: devis-d-ete-elegance-coeur\ndescription: "Prépare les devis\. Quand l’utiliser : /)
  for (const part of ['# Devis d’été : Élégance & Cœur', 'Une fleuriste', composed]) expect(content).toContain(part)
})

const id = '0198c0de-0000-7000-8000-0000abcdef12'
test.each([
  ['Mon Assistant N°1', 'mon-assistant-n-1'],
  ['Claude', 'assistant-abcdef12'],
  ['claclaudeude et anthropic', 'et'],
  ['日本語 🌸', 'assistant-abcdef12'],
  ['x'.repeat(60) + '-yz', 'x'.repeat(60) + '-yz'],
])('donne à « %s » un nom accepté par les IA', (name, expected) => {
  expect(skillName({ id, name })).toBe(expected)
  const sent = uploadName({ id, name })
  expect(sent).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  expect(sent.length).toBeLessThanOrEqual(64)
  expect(sent.endsWith('-abcdef12')).toBe(true)
})

test('la description exportée tient sur une ligne, dans la limite des IA, quelles que soient les réponses', () => {
  const source = {
    id,
    name: 'Essai',
    description: '"'.repeat(200),
    when: '<b>\n---\n: ' + 'é'.repeat(690),
    context: '',
    mission: 'Mission',
  }
  const { content } = buildSkill(source)
  const line = content.split('\n')[2]!
  const description = JSON.parse(line.slice('description: '.length)) as string
  expect(content.split('\n')[3]).toBe('---')
  expect(description.length).toBeLessThanOrEqual(1_024)
  expect(description).not.toMatch(/[<>\n]/)
  expect(content).not.toContain('## Contexte')
})
