import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { MAX_CONNECTORS } from '../src/connectors.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { createSecretBox } from '../src/secret-box.ts'
import { startFakeAi } from './fake-ai.ts'
import { testConfig, testOptions } from './helpers.ts'
import { clearDatabase, createTeam, devis, type Account } from './team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let ai: Awaited<ReturnType<typeof startFakeAi>>
let app: FastifyInstance
/** Tout ce que l'application a renvoyé ou journalisé pendant un test. */
let seen: string[]
const { createAccount, restrict, call: rawCall, addSpace } = createTeam(() => app, db)
const call = async (...args: Parameters<typeof rawCall>) => {
  const answer = await rawCall(...args)
  seen.push(JSON.stringify(answer.body))
  return answer
}
const status = async (...args: Parameters<typeof rawCall>) => {
  const { code, body } = await call(...args)
  return [code, body.status]
}
let camille: Account

const key = 'sk-fleurs-secret-1234'
const claude = { name: 'Claude boutique', provider: 'anthropic', key, model: 'claude-essai' }
const gpt = { name: 'ChatGPT', provider: 'openai', key, model: 'gpt-essai' }
const add = (input: object, account = camille) => status(account, 'POST', '/connectors', input)
const list = async (account = camille) => (await call(account, 'GET', '/connectors')).body.connectors
const idOf = async (name: string) =>
  (await list()).find((row: { name: string }) => row.name === name).id as string

beforeAll(async () => {
  ai = await startFakeAi()
})
beforeEach(async () => {
  await clearDatabase(db)
  ai.state.down = false
  ai.state.retired.clear()
  seen = []
  app = await buildApp({
    ...options,
    config: { ...testConfig, trustedProxies: 1, aiTestUrl: ai.url },
    logger: { write: (line) => void seen.push(line) },
  })
  camille = await createAccount('camille')
})
afterEach(async () => {
  await app.close()
  // Aucune clé, acceptée ou refusée, ne ressort du serveur.
  expect(seen.join('\n')).not.toMatch(/secret-|refusee/)
})
afterAll(async () => {
  await ai.close()
  await options.pool.end()
})

test('liste les modèles de la clé, sans ceux qui ne peuvent pas utiliser un assistant', async () => {
  const models = (provider: string) => call(camille, 'POST', '/connectors/models', { provider, key: ` ${key}\n` })
  expect((await models('anthropic')).body.models).toEqual([{ id: 'claude-essai', label: 'Claude Essai', usesTools: true }])
  expect((await models('openai')).body.models.map(({ id }: { id: string }) => id)).toEqual(['gpt-autre', 'gpt-essai'])
  expect(await db.$count(schema.connector)).toBe(0)
})

test('ajoute plusieurs connecteurs, vers la même IA ou une autre, avec une clé chiffrée', async () => {
  expect(await add(claude)).toEqual([200, 'ok'])
  expect(await add({ ...claude, name: 'Claude atelier' })).toEqual([200, 'ok'])
  expect(await add(gpt)).toEqual([200, 'ok'])
  expect(await list()).toEqual([
    expect.objectContaining({ name: 'ChatGPT', provider: 'openai', modelLabel: 'gpt-essai' }),
    expect.objectContaining({ name: 'Claude atelier' }),
    {
      id: expect.any(String),
      name: 'Claude boutique',
      provider: 'anthropic',
      app: 'Claude',
      icon: expect.stringMatching(/^<svg /),
      installed: false,
      model: 'claude-essai',
      modelLabel: 'Claude Essai',
      keyHint: '1234',
      status: 'connected',
      checkedAt: expect.any(String),
      assistants: 0,
      assistantsWithTools: 0,
      usesTools: true,
    },
  ])
  const rows = await db.select().from(schema.connector)
  for (const row of rows) expect(row.encryptedKey.includes('secret')).toBe(false)
  expect(new Set(rows.map((row) => row.encryptedKey.toString('hex'))).size).toBe(3)

  const id = await idOf('ChatGPT')
  expect((await call(camille, 'POST', '/connectors/models', { connectorId: id })).body.models).toHaveLength(2)
})

test('refuse une clé, un modèle ou un nom qui ne va pas, sans rien garder', async () => {
  const refused = { ...claude, key: 'cle-refusee' }
  expect(await status(camille, 'POST', '/connectors/models', { provider: 'openai', key: 'cle-refusee' })).toEqual([422, 'invalid_key'])
  expect(await add(refused)).toEqual([422, 'invalid_key'])
  expect(await add({ ...claude, model: 'claude-inconnu' })).toEqual([422, 'unknown_model'])
  for (const wrong of [{ name: ' ' }, { name: 'x'.repeat(61) }, { provider: 'Autre IA' }, { key: 'clé accentuée' }]) {
    expect(await add({ ...claude, ...wrong })).toEqual([400, 'invalid_request'])
  }
  expect(await add({ ...claude, provider: 'autre' })).toEqual([422, 'unknown_provider'])
  ai.state.down = true
  expect(await add(claude)).toEqual([502, 'provider_unavailable'])
  expect(await db.$count(schema.connector)).toBe(0)

  ai.state.down = false
  expect(await add(claude)).toEqual([200, 'ok'])
  expect(await add({ ...gpt, name: 'CLAUDE Boutique' })).toEqual([409, 'name_taken'])
})

test('limite le nombre de connecteurs', async () => {
  await add(claude)
  const [row] = await db.select().from(schema.connector)
  const { id: _, ...copy } = row!
  await db
    .insert(schema.connector)
    .values(Array.from({ length: MAX_CONNECTORS - 1 }, (_value, index) => ({ ...copy, name: `n${index}` })))
  expect(await add(gpt)).toEqual([422, 'too_many_connectors'])
})

test('teste un connecteur et enregistre son état', async () => {
  await add(claude)
  const id = await idOf('Claude boutique')
  const check = () => status(camille, 'POST', `/connectors/${id}/check`)
  const before = (await list())[0].checkedAt
  expect(await check()).toEqual([200, 'ok'])
  expect(Date.parse((await list())[0].checkedAt)).toBeGreaterThan(Date.parse(before))

  ai.state.retired.add('claude-essai')
  expect(await check()).toEqual([422, 'unknown_model'])
  expect(await list()).toMatchObject([{ status: 'to_check' }])
  ai.state.retired.clear()
  expect(await check()).toEqual([200, 'ok'])

  // Une panne de l'IA ne dit rien de la clé.
  ai.state.down = true
  expect(await check()).toEqual([502, 'provider_unavailable'])
  expect(await list()).toMatchObject([{ status: 'connected' }])

  // Si CONNECTOR_SECRET change, la clé est illisible : il faut la saisir à nouveau.
  ai.state.down = false
  const box = createSecretBox('un-autre-secret-de-plus-de-32-caracteres')
  await db.update(schema.connector).set({ encryptedKey: box.seal(key, id) })
  expect(await check()).toEqual([422, 'invalid_key'])
  expect(await list()).toMatchObject([{ status: 'to_check' }])
})

test('change le nom, le modèle ou la clé, et garde l’ancienne clé si la nouvelle est refusée', async () => {
  await add(gpt)
  const id = await idOf('ChatGPT')
  const change = (payload: object) => status(camille, 'PATCH', `/connectors/${id}`, payload)
  const stored = async () => (await db.select().from(schema.connector))[0]!

  ai.state.down = true
  expect(await change({ name: 'Bureau' })).toEqual([200, 'ok'])
  ai.state.down = false
  expect(await change({ model: 'gpt-autre' })).toEqual([200, 'ok'])
  expect(await change({ model: 'gpt-inconnu' })).toEqual([422, 'unknown_model'])
  const { encryptedKey } = await stored()
  expect(await change({ key: 'cle-refusee' })).toEqual([422, 'invalid_key'])
  expect(await stored()).toMatchObject({ name: 'Bureau', model: 'gpt-autre', encryptedKey })
  expect(await change({ key: 'sk-fleurs-secret-5678' })).toEqual([200, 'ok'])
  expect(await list()).toMatchObject([{ keyHint: '5678', status: 'connected', model: 'gpt-autre' }])
})

test('supprimer un connecteur laisse ses assistants sans connecteur', async () => {
  await add(claude)
  const connectorId = await idOf('Claude boutique')
  const space = await addSpace(camille)
  const { body } = await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, connectorId })
  expect(await list()).toMatchObject([{ assistants: 1 }])
  const linked = (await call(camille, 'GET', `/assistants/${body.id}`)).body.assistant
  expect(linked.connector).toEqual({
    id: connectorId,
    name: 'Claude boutique',
    provider: 'anthropic',
    app: 'Claude',
    company: 'Anthropic',
    icon: expect.stringMatching(/^<svg /),
    installed: false,
    notice: null,
    model: 'claude-essai',
    modelLabel: 'Claude Essai',
    status: 'connected',
    usesTools: true,
  })

  expect(await status(camille, 'DELETE', `/connectors/${connectorId}`)).toEqual([200, 'ok'])
  expect(await db.$count(schema.connector)).toBe(0)
  expect((await call(camille, 'GET', `/assistants/${body.id}`)).body.assistant).toMatchObject({ connector: null })
})

test('seul un ADMIN gère les connecteurs, les autres ne voient que le choix', async () => {
  await add(claude)
  const id = await idOf('Claude boutique')
  const lea = await createAccount('lea')
  await restrict(lea, ['CREATE', 'DELETE', 'EXPORT', 'IMPORT', 'READ', 'WRITE'], camille)
  const routes = [
    ['GET', '/connectors'],
    ['POST', '/connectors', claude],
    ['POST', '/connectors/models', { connectorId: id }],
    ['PATCH', `/connectors/${id}`, { name: 'Pris' }],
    ['POST', `/connectors/${id}/check`],
    ['DELETE', `/connectors/${id}`],
  ] as const
  for (const [method, url, payload] of routes) {
    expect(await status({ cookie: '' }, method, url, payload)).toEqual([401, 'signed_out'])
    expect(await status(lea, method, url, payload)).toEqual([403, 'forbidden'])
  }
  const choices = await call(lea, 'GET', '/connectors/choices')
  expect(choices.body.connectors).toEqual([
    {
      id,
      name: 'Claude boutique',
      provider: 'anthropic',
      app: 'Claude',
      icon: expect.stringMatching(/^<svg /),
      installed: false,
      model: 'claude-essai',
      modelLabel: 'Claude Essai',
      status: 'connected',
      usesTools: true,
    },
  ])
  await restrict(lea, ['WRITE'])
  expect(await status(lea, 'GET', '/connectors/choices')).toEqual([403, 'forbidden'])
})

test('une autre organisation ne voit ni n’utilise un connecteur, sauf un SUPER_ADMIN qui la choisit', async () => {
  await add(claude)
  const id = await idOf('Claude boutique')
  const hugo = await createAccount('hugo')
  expect(await list(hugo)).toEqual([])
  expect((await call(hugo, 'GET', '/connectors/choices')).body.connectors).toEqual([])
  for (const [method, url, payload] of [
    ['POST', '/connectors/models', { connectorId: id }],
    ['PATCH', `/connectors/${id}`, { name: 'Pris' }],
    ['POST', `/connectors/${id}/check`],
    ['DELETE', `/connectors/${id}`],
  ] as const) {
    expect(await status(hugo, method, url, payload)).toEqual([404, 'not_found'])
  }
  const space = await addSpace(hugo)
  const borrowed = { ...devis, connectorId: id }
  expect(await status(hugo, 'POST', `/workspaces/${space}/assistants`, borrowed)).toEqual([404, 'not_found'])

  expect(await status(hugo, 'GET', '/connectors', undefined, camille.organizationId)).toEqual([403, 'forbidden'])
  await restrict(hugo, [])
  await db.insert(schema.userRole).values({ userId: hugo.id, role: 'SUPER_ADMIN' })
  const chosen = await call(hugo, 'GET', '/connectors', undefined, camille.organizationId)
  expect(chosen.body.connectors).toMatchObject([{ id }])
})

test('une clé chiffrée ne s’ouvre ni ailleurs, ni modifiée', () => {
  const box = createSecretBox('un-secret-d-au-moins-32-caracteres')
  const sealed = box.seal(key, 'a')
  expect(box.open(sealed, 'a')).toBe(key)
  expect(() => box.open(sealed, 'b')).toThrow()
  const changed = Buffer.from(sealed)
  changed[changed.length - 1]! ^= 1
  expect(() => box.open(changed, 'a')).toThrow()
})
