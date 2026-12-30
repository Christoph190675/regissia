import { eq } from 'drizzle-orm'
import { strFromU8, unzipSync } from 'fflate'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { MAX_ASSISTANTS, MAX_COMPETENCES, MAX_TOOLS } from '../src/assistants.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { composeCompetence } from '../src/skill.ts'
import { testConfig, testOptions } from './helpers.ts'
import { chiffrage, clearDatabase, createTeam, devis, relance, type Account } from './team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let app: FastifyInstance
const { headers, createAccount, restrict, call, status, addSpace, addCompetence } = createTeam(() => app, db)
let camille: Account
let space: string

const add = async (change: object = {}, account = camille) =>
  (await call(account, 'POST', `/workspaces/${space}/assistants`, { ...devis, ...change })).body.id as string
const read = async (id: string, account = camille) => (await call(account, 'GET', `/assistants/${id}`)).body.assistant
const write = (id: string, change: object, account = camille) => status(account, 'PATCH', `/assistants/${id}`, change)
const activate = (tool: string) => status(camille, 'PUT', `/tools/${tool}`)

beforeEach(async () => {
  await clearDatabase(db)
  app = await buildApp({
    ...options,
    config: { ...testConfig, trustedProxies: 1 },
    extraTools: new URL('./tools/', import.meta.url),
    extraProviders: new URL('./providers/', import.meta.url),
  })
  camille = await createAccount('camille')
  space = await addSpace(camille)
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

const card = ({ name, description }: typeof relance, id: string) => ({ id, name, description, complete: true })

test('crée un assistant et le relit avec ses compétences et le contexte de son espace', async () => {
  const second = await addCompetence(camille, relance)
  const first = await addCompetence(camille, chiffrage)
  const id = await add({ name: ' Devis de mariage ', competenceIds: [second, first] })
  expect(await read(id)).toEqual({
    id,
    name: 'Devis de mariage',
    description: 'Prépare les devis',
    workspace: { id: space, name: 'Clients' },
    context: { text: expect.stringContaining('Une fleuriste'), complete: true },
    competences: [card(chiffrage, first), card(relance, second)],
    tools: [],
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

test('change ses compétences sans toucher au reste, et suit le contexte de l’espace', async () => {
  const first = await addCompetence(camille, chiffrage)
  const second = await addCompetence(camille, relance)
  const id = await add({ competenceIds: [first] })
  const competences = async () => (await read(id)).competences.map((one: { id: string }) => one.id)

  await call(camille, 'PATCH', `/assistants/${id}`, { name: 'Devis' })
  expect(await competences()).toEqual([first])
  await call(camille, 'PATCH', `/assistants/${id}`, { competenceIds: [first, second] })
  expect(await competences()).toEqual([first, second])
  expect(await read(id)).toMatchObject({ name: 'Devis', description: 'Prépare les devis' })
  await call(camille, 'PATCH', `/assistants/${id}`, { competenceIds: [] })
  expect(await competences()).toEqual([])
  // Retirée de l'assistant, une compétence reste dans la liste commune.
  expect(await db.$count(schema.competence)).toBe(2)

  const own = { identity: 'Une photographe', audience: 'Des mariés', priority: 'Vite' }
  await call(camille, 'PATCH', `/workspaces/${space}`, { context: { answers: own, instructions: null } })
  expect((await read(id)).context.text).toContain('Une photographe')
})

test('refuse un nom déjà pris, une compétence disparue et une saisie invalide', async () => {
  const url = `/workspaces/${space}/assistants`
  const kept = await addCompetence(camille, chiffrage)
  const id = await add({ competenceIds: [kept] })
  const gone = await addCompetence(camille, relance)
  await call(camille, 'DELETE', `/competences/${gone}`)
  const wrongLinks = { name: 'Autre', competenceIds: [kept, gone] }
  expect(await status(camille, 'POST', url, { ...devis, ...wrongLinks })).toEqual([422, 'unknown_competence'])
  expect(await status(camille, 'PATCH', `/assistants/${id}`, wrongLinks)).toEqual([422, 'unknown_competence'])
  expect(await read(id)).toMatchObject({ name: devis.name, competences: [{ id: kept }] })

  expect(await status(camille, 'POST', url, { ...devis, name: 'DEVIS de mariage' })).toEqual([409, 'name_taken'])
  const many = Array.from({ length: MAX_COMPETENCES + 1 }, (_, index) => `0198c0de-0000-7000-8000-0000000000${index + 10}`)
  for (const wrong of [
    { name: ' ' },
    { name: 'x'.repeat(61) },
    { description: '' },
    { description: 'x'.repeat(201) },
    { description: 'a\nb' },
    { competenceIds: ['autre'] },
    { competenceIds: [kept, kept] },
    { competenceIds: many },
  ]) {
    expect(await status(camille, 'POST', url, { ...devis, ...wrong })).toEqual([400, 'invalid_request'])
  }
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
  const id = await add({ competenceIds: [await addCompetence(camille)] })
  const lea = await createAccount('lea')
  const actions: Record<string, [Parameters<typeof call>[1], string, object?][]> = {
    READ: [
      ['GET', `/workspaces/${space}/assistants`],
      ['GET', `/assistants/${id}`],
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

test('télécharge un seul ZIP, avec le contexte et toutes ses compétences', async () => {
  const competenceIds = [await addCompetence(camille, chiffrage), await addCompetence(camille, relance)]
  const id = await add({ name: 'Devis d’été : Élégance & Cœur', competenceIds })
  const response = await app.inject({ url: `/api/assistants/${id}/skill`, headers: headers(camille.cookie) })
  expect(response.headers['content-disposition']).toBe('attachment; filename="devis-d-ete-elegance-coeur.zip"')
  const files = Object.entries(unzipSync(response.rawPayload)).map(([path, content]) => [path, strFromU8(content)])
  expect(files).toEqual([
    ['devis-d-ete-elegance-coeur/SKILL.md', expect.stringMatching(/Une fleuriste[^]*### Chiffrage[^]*### Relance de facture/)],
    ['devis-d-ete-elegance-coeur/competences/chiffrage.md', composeCompetence(chiffrage)],
    ['devis-d-ete-elegance-coeur/competences/relance-de-facture.md', composeCompetence(relance)],
  ])
})

test('donne des outils actifs, les règle, et garde ceux que l’ADMIN désactive', async () => {
  const id = await add()
  const notion = { tool: 'notion', mode: 'read' }
  expect(await write(id, { tools: [notion] })).toEqual([422, 'unknown_tool'])
  await activate('notion')
  await activate('gmail')
  expect(await write(id, { tools: [{ tool: 'gmail', mode: 'approve' }, notion] })).toEqual([200, 'ok'])
  expect((await read(id)).tools).toEqual([
    expect.objectContaining({ tool: 'gmail', name: 'Gmail', mode: 'approve', available: true, compatible: true, account: null }),
    {
      tool: 'notion',
      name: 'Notion',
      icon: expect.stringMatching(/^<svg /),
      company: 'Notion',
      mode: 'read',
      available: true,
      compatible: true,
      reason: null,
      onlyWith: null,
      account: null,
    },
  ])

  await status(camille, 'DELETE', '/tools/notion')
  expect((await read(id)).tools[1]).toMatchObject({ tool: 'notion', available: false })
  // Il peut être gardé, réglé ou retiré, mais plus ajouté.
  expect(await write(id, { name: 'Autre nom' })).toEqual([200, 'ok'])
  expect(await write(id, { tools: [{ ...notion, mode: 'approve' }] })).toEqual([200, 'ok'])
  expect(await write(id, { tools: [] })).toEqual([200, 'ok'])
  expect(await write(id, { tools: [notion] })).toEqual([422, 'unknown_tool'])
  expect((await read(id)).tools).toEqual([])
})

test('refuse des outils en trop, en double, inconnus ou mal réglés, sans rien enregistrer', async () => {
  const ids = ['notion', 'gmail', 'google-drive', 'google-sheets', 'google-agenda', 'reserve']
  for (const tool of ids) await activate(tool)
  const id = await add({ tools: [{ tool: 'gmail', mode: 'read' }] })
  const all = ids.map((tool) => ({ tool, mode: 'read' }))
  expect(await write(id, { tools: all })).toEqual([400, 'invalid_request'])
  expect(await write(id, { tools: [all[0], { ...all[0], mode: 'approve' }] })).toEqual([400, 'invalid_request'])
  expect(await write(id, { tools: [{ tool: 'notion', mode: 'tout' }] })).toEqual([400, 'invalid_request'])
  expect(await write(id, { name: 'Perdu', tools: [{ tool: 'inconnu', mode: 'read' }] })).toEqual([422, 'unknown_tool'])
  expect(await read(id)).toMatchObject({ name: devis.name, tools: [{ tool: 'gmail' }] })
  expect(await write(id, { tools: all.slice(0, MAX_TOOLS) })).toEqual([200, 'ok'])
  const before = await db.$count(schema.assistant)
  await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, name: 'Raté', tools: [{ tool: 'inconnu', mode: 'read' }] })
  expect(await db.$count(schema.assistant)).toBe(before)
})

test('choisir des outils demande le droit de modifier, et une autre organisation n’a pas les mêmes', async () => {
  await activate('notion')
  const id = await add({ tools: [{ tool: 'notion', mode: 'read' }] })
  const louis = await createAccount('louis')
  await restrict(louis, ['READ', 'EXPORT'], camille)
  expect(await write(id, { tools: [] }, louis)).toEqual([403, 'forbidden'])
  expect((await read(id, louis)).tools).toMatchObject([{ tool: 'notion', mode: 'read' }])
  const autre = await createAccount('autre')
  expect(await write(id, { tools: [] }, autre)).toEqual([404, 'not_found'])
  const other = await addSpace(autre)
  const payload = { ...devis, tools: [{ tool: 'notion', mode: 'read' }] }
  expect(await status(autre, 'POST', `/workspaces/${other}/assistants`, payload)).toEqual([422, 'unknown_tool'])
})

test('dit pourquoi un outil ne marche pas avec l’IA choisie, et combien d’assistants le changement touche', async () => {
  for (const tool of ['notion', 'reserve']) await activate(tool)
  const id = await add({ tools: [{ tool: 'notion', mode: 'read' }, { tool: 'reserve', mode: 'read' }] })
  const reasons = async () => (await read(id)).tools.map(({ reason }: { reason: string | null }) => reason)
  // Sans connecteur, rien à vérifier.
  expect(await reasons()).toEqual([null, null])

  await call(camille, 'POST', '/connectors', { name: 'Fictive', provider: 'fictive', key: 'cle', model: 'fictive-1' })
  const list = async () => (await call(camille, 'GET', '/connectors')).body.connectors
  const [{ id: connectorId }] = await list()
  await write(id, { connectorId })
  await add({ name: 'Sans outil', connectorId })
  expect(await reasons()).toEqual([null, 'reserved'])
  expect((await read(id)).tools[1]).toMatchObject({ compatible: false, onlyWith: [{ provider: 'anthropic', app: 'Claude' }] })
  expect(await list()).toMatchObject([{ usesTools: true, assistants: 2, assistantsWithTools: 1 }])

  const { models } = (await call(camille, 'POST', '/connectors/models', { connectorId })).body
  expect(models.map(({ usesTools }: { usesTools: boolean }) => usesTools)).toEqual([true, false])
  await call(camille, 'PATCH', `/connectors/${connectorId}`, { model: 'fictive-sans-outils' })
  expect(await reasons()).toEqual(['no_tools', 'no_tools'])
  expect(await list()).toMatchObject([{ usesTools: false }])
  // Rien n'est retiré.
  expect((await read(id)).tools).toHaveLength(2)
})

test('l’export cite les outils sans aucun compte, et un changement de réglage est à renvoyer', async () => {
  await activate('notion')
  const id = await add({ competenceIds: [await addCompetence(camille)], tools: [{ tool: 'notion', mode: 'approve' }] })
  await db.insert(schema.toolAccount).values({
    id,
    organizationId: camille.organizationId,
    userId: camille.id,
    tool: 'notion',
    label: 'compte-personnel',
    encryptedTokens: Buffer.from('acces'),
    status: 'linked',
    linkedAt: new Date(),
  })
  const response = await app.inject({ url: `/api/assistants/${id}/skill`, headers: headers(camille.cookie) })
  const text = Object.values(unzipSync(new Uint8Array(response.rawPayload))).map((file) => strFromU8(file)).join('\n')
  expect(text).toContain('- Notion : consulter, et modifier seulement avec l’accord')
  expect(text).not.toMatch(/compte-personnel|acces/)
  expect((await read(id)).tools).toMatchObject([{ account: 'linked' }])
})
