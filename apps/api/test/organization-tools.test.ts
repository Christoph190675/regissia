import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { startFakeAi } from './fake-ai.ts'
import { testConfig, testOptions } from './helpers.ts'
import { clearDatabase, createTeam, devis, type Account } from './team.ts'
import { createToolTeam } from './tool-team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let ai: Awaited<ReturnType<typeof startFakeAi>>
let app: FastifyInstance
const team = createTeam(() => app, db)
const { createAccount, restrict, call, status, addSpace, addCompetence } = team
const { activate, link } = createToolTeam(team)
let camille: Account

const start = (config = {}) =>
  buildApp({
    ...options,
    config: { ...testConfig, trustedProxies: 1, aiTestUrl: ai.url, ...config },
    extraTools: new URL('./tools/', import.meta.url),
  })
const list = async (account = camille) => (await call(account, 'GET', '/tools')).body.tools as Record<string, unknown>[]

beforeAll(async () => {
  ai = await startFakeAi()
})
beforeEach(async () => {
  await clearDatabase(db)
  await db.delete(schema.toolClient)
  ai.apps.reset()
  app = await start()
  camille = await createAccount('camille')
})
afterEach(() => app.close())
afterAll(async () => {
  await ai.close()
  await options.pool.end()
})

test('un ADMIN voit tout le catalogue, sans aucun outil actif au départ', async () => {
  const tools = await list()
  expect(tools.map(({ name }) => name)).toEqual(['Gmail', 'Google Agenda', 'Google Drive', 'Google Sheets', 'Notion', 'Réservé'])
  expect(tools.find(({ id }) => id === 'notion')).toEqual({
    id: 'notion',
    name: 'Notion',
    company: 'Notion',
    icon: expect.stringMatching(/^<svg /),
    summary: expect.any(String),
    onlyWith: null, similar: [],
    active: false,
    configured: true,
    assistants: 0,
    accounts: 0,
  })
  expect(tools.find(({ id }) => id === 'reserve')).toMatchObject({ onlyWith: [{ provider: 'anthropic', app: 'Claude' }] })
})

test('un outil activé est proposé dans cette organisation seulement', async () => {
  expect(await activate(camille, 'notion')).toEqual([200, 'ok'])
  expect(await activate(camille, 'notion')).toEqual([200, 'ok'])
  expect(await activate(camille, 'inconnu')).toEqual([404, 'not_found'])
  const louis = await createAccount('louis')
  await restrict(louis, ['READ'], camille)
  expect(await list(louis)).toEqual([expect.objectContaining({ id: 'notion', active: true })])
  // Son usage ne regarde que l'ADMIN.
  expect((await list(louis))[0]).not.toHaveProperty('accounts')
  const autre = await createAccount('autre')
  expect((await list(autre)).filter(({ active }) => active)).toEqual([])
})

test('désactiver un outil dit d’abord qui s’en sert, puis efface les comptes reliés', async () => {
  await activate(camille, 'notion')
  await activate(camille, 'gmail')
  await link(camille, 'notion')
  await link(camille, 'gmail')
  const space = await addSpace(camille)
  const competenceIds = [await addCompetence(camille)]
  await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, competenceIds, tools: [{ tool: 'notion', mode: 'read' }] })
  expect((await list()).find(({ id }) => id === 'notion')).toMatchObject({ assistants: 1, accounts: 1 })

  expect(await status(camille, 'DELETE', '/tools/notion')).toEqual([200, 'ok'])
  expect(await status(camille, 'DELETE', '/tools/notion')).toEqual([404, 'not_found'])
  expect((await db.select().from(schema.toolAccount)).map(({ tool }) => tool)).toEqual(['gmail'])
  // L'assistant le garde, pour le signaler.
  expect((await list()).find(({ id }) => id === 'notion')).toMatchObject({ active: false, assistants: 1, accounts: 0 })
})

test('sans inscription chez Google, l’application démarre et Google ne peut pas être activé', async () => {
  await app.close()
  app = await start({ google: undefined })
  expect((await list()).find(({ id }) => id === 'gmail')).toMatchObject({ configured: false })
  expect(await activate(camille, 'gmail')).toEqual([409, 'not_configured'])
  expect(await activate(camille, 'notion')).toEqual([200, 'ok'])
})

test('seul un ADMIN active et désactive, et la liste demande le droit de lire', async () => {
  await activate(camille, 'notion')
  const louis = await createAccount('louis')
  await restrict(louis, ['READ', 'WRITE', 'CREATE', 'DELETE', 'EXPORT'], camille)
  expect(await activate(louis, 'gmail')).toEqual([403, 'forbidden'])
  expect(await status(louis, 'DELETE', '/tools/notion')).toEqual([403, 'forbidden'])
  await restrict(louis, [])
  expect(await status(louis, 'GET', '/tools')).toEqual([403, 'forbidden'])
  const nobody = { ...louis, cookie: '' }
  for (const [method, url] of [['GET', '/tools'], ['PUT', '/tools/gmail'], ['DELETE', '/tools/notion']] as const) {
    expect(await status(nobody, method, url)).toEqual([401, 'signed_out'])
  }
  // Un ADMIN ne touche qu'à sa propre organisation.
  const autre = await createAccount('autre')
  expect(await status(autre, 'DELETE', '/tools/notion')).toEqual([404, 'not_found'])
  expect(await db.$count(schema.organizationTool)).toBe(1)
})
