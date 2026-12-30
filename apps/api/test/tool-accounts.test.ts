import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import { purgeExpired } from '../src/maintenance.ts'
import * as schema from '../src/schema.ts'
import { createSecretBox } from '../src/secret-box.ts'
import { startFakeAi } from './fake-ai.ts'
import { testConfig, testOptions } from './helpers.ts'
import { clearDatabase, createTeam, type Account } from './team.ts'
import { createToolTeam, decide } from './tool-team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let ai: Awaited<ReturnType<typeof startFakeAi>>
let app: FastifyInstance
/** Tout ce que l'application a renvoyé ou journalisé pendant un test. */
let seen: string[]
const team = createTeam(() => app, db)
const { createAccount, restrict } = team
const call: typeof team.call = async (...args) => {
  const answer = await team.call(...args)
  // L'adresse de la page d'accord n'est pas un secret, mais ne contient aucun accès non plus.
  seen.push(JSON.stringify(answer.body))
  return answer
}
const status = async (...args: Parameters<typeof call>) => {
  const { code, body } = await call(...args)
  return [code, body.status]
}
const { activate, begin, finish, link } = createToolTeam({ call, status })
let camille: Account
let louis: Account

const accounts = async (account = camille, organizationId?: string) =>
  (await call(account, 'GET', '/tool-accounts', undefined, organizationId)).body.accounts
const actions = (tool: string, account = camille) => call(account, 'GET', `/tool-accounts/${tool}/actions`)
const expire = (minutes: number) => db.update(schema.toolLink).set({ expiresAt: new Date(Date.now() - minutes * 60_000) })

const start = (config = {}) =>
  buildApp({
    ...options,
    config: { ...testConfig, trustedProxies: 1, aiTestUrl: ai.url, ...config },
    logger: { write: (line) => void seen.push(line) },
  })

beforeAll(async () => {
  ai = await startFakeAi()
})
beforeEach(async () => {
  await clearDatabase(db)
  await db.delete(schema.toolClient)
  ai.apps.reset()
  seen = []
  app = await start()
  camille = await createAccount('camille')
  louis = await createAccount('louis')
  await restrict(louis, ['READ', 'EXPORT'], camille)
  for (const tool of ['notion', 'gmail', 'google-drive']) await activate(camille, tool)
})
afterEach(async () => {
  await app.close()
  // Aucun accès, code ou renouvellement ne ressort du serveur, même après un refus.
  expect(seen.join('\n')).not.toMatch(/tres-confidentiel|cle-du-client/)
})
afterAll(async () => {
  await ai.close()
  await options.pool.end()
})

test('relie un compte par l’accord donné chez l’application, avec des accès chiffrés', async () => {
  const url = new URL(await begin(camille, 'gmail'))
  expect(url.pathname).toBe('/accounts.google.com/o/oauth2/v2/auth')
  expect(url.searchParams.get('scope')!.split(' ')).toEqual(
    ['gmail.readonly', 'gmail.compose', 'gmail.modify'].map((scope) => `https://www.googleapis.com/auth/${scope}`),
  )
  expect(await accounts()).toEqual([])
  expect(await finish(camille, await decide(url.href))).toEqual([200, 'ok'])
  await link(camille, 'notion')
  expect(await accounts()).toEqual([
    { tool: 'gmail', name: 'Gmail', icon: expect.any(String), label: 'camille@example.com', status: 'linked', linkedAt: expect.any(String) },
    { tool: 'notion', name: 'Notion', icon: expect.any(String), label: null, status: 'linked', linkedAt: expect.any(String) },
  ])
  const stored = await db.select().from(schema.toolAccount)
  for (const { encryptedTokens, id } of stored) {
    expect(encryptedTokens.toString('latin1')).not.toContain('confidentiel')
    // Une clé de connecteur n'ouvre pas un accès, même avec le même réglage.
    expect(() => createSecretBox(testConfig.connectorSecret).open(encryptedTokens, id)).toThrow()
    expect(createSecretBox(testConfig.connectorSecret, 'tool').open(encryptedTokens, id)).toContain('confidentiel')
  }
  expect(await db.$count(schema.toolLink)).toBe(0)
})

test('Regissia ne s’inscrit qu’une fois chez Notion, et recommence si son adresse change', async () => {
  await link(camille, 'notion')
  await link(louis, 'notion', 'louis')
  expect(ai.apps.clients.size).toBe(1)
  await app.close()
  app = await start({ appUrl: 'http://localhost:4173' })
  await begin(camille, 'notion')
  expect(ai.apps.clients.size).toBe(2)
  // Les comptes déjà reliés gardent leur inscription.
  expect((await actions('notion')).code).toBe(200)
})

test('un refus ou une autorisation décochée ne relie rien, et l’on peut recommencer', async () => {
  expect(await finish(camille, await decide(await begin(camille, 'gmail'), 'non'))).toEqual([422, 'access_denied'])
  expect(await finish(camille, await decide(await begin(camille, 'gmail'), 'partiel'))).toEqual([422, 'missing_scope'])
  expect(ai.apps.revoked).toBe(1)
  expect(await accounts()).toEqual([])
  await link(camille, 'gmail')
  expect(await accounts()).toHaveLength(1)
})

test('une liaison ne sert qu’une fois, à sa personne, dans son organisation et à temps', async () => {
  const answer = await decide(await begin(camille, 'notion'))
  expect(await finish(louis, answer)).toEqual([410, 'link_expired'])
  expect(await finish(camille, { ...answer, state: 'inventee' })).toEqual([410, 'link_expired'])
  expect(await finish(camille, answer)).toEqual([200, 'ok'])
  expect(await finish(camille, answer)).toEqual([410, 'link_expired'])

  const late = await decide(await begin(louis, 'notion'))
  await expire(1)
  expect(await finish(louis, late)).toEqual([410, 'link_expired'])
  await begin(louis, 'notion')
  await expire(1)
  await purgeExpired(db)
  expect(await db.$count(schema.toolLink)).toBe(0)
})

test('un SUPER_ADMIN qui change d’organisation en chemin ne relie rien', async () => {
  const root = await createAccount('racine')
  await db.insert(schema.userRole).values({ userId: root.id, role: 'SUPER_ADMIN' })
  await activate(root, 'notion')
  const answer = await decide(await begin(root, 'notion', camille.organizationId))
  expect(await finish(root, answer)).toEqual([410, 'link_expired'])
  expect(await finish(root, answer, camille.organizationId)).toEqual([200, 'ok'])
  expect(await accounts(root)).toEqual([])
  expect(await accounts(root, camille.organizationId)).toHaveLength(1)
})

test('un compte ne sert qu’à sa personne : ni un collègue, ni un ADMIN, ni une autre organisation ne le voit', async () => {
  await link(louis, 'gmail', 'louis')
  expect(await accounts(camille)).toEqual([])
  expect((await actions('gmail', camille)).body.status).toBe('not_linked')
  expect(await status(camille, 'DELETE', '/tool-accounts/gmail')).toEqual([404, 'not_found'])
  const { body } = await call(camille, 'GET', '/tools')
  expect(JSON.stringify(body)).not.toContain('louis@')
  const autre = await createAccount('autre')
  await activate(autre, 'gmail')
  expect(await accounts(autre)).toEqual([])
  expect(await accounts(louis)).toHaveLength(1)
})

test('retirer un compte l’efface, et l’annule chez l’éditeur quand rien d’autre ne s’en sert', async () => {
  await link(camille, 'gmail')
  await link(camille, 'google-drive')
  await link(camille, 'notion')
  const remove = async (tool: string) => (await call(camille, 'DELETE', `/tool-accounts/${tool}`)).body
  // Google annulerait aussi l'accès à Drive.
  expect(await remove('gmail')).toMatchObject({ status: 'ok', revoked: false, manageUrl: expect.stringContaining('google.com') })
  expect((await actions('google-drive')).code).toBe(200)
  expect(await remove('google-drive')).toMatchObject({ revoked: true })
  expect(await remove('notion')).toMatchObject({ revoked: true })
  expect(await accounts()).toEqual([])
  expect(ai.apps.access.size).toBeLessThan(3)
  // Une panne de l'éditeur n'empêche pas d'effacer.
  await link(camille, 'notion')
  ai.apps.down.add('mcp.notion.com')
  expect(await remove('notion')).toMatchObject({ status: 'ok', revoked: false, manageUrl: expect.stringContaining('notion.so') })
  expect(await accounts()).toEqual([])
})

test('un accès expiré est renouvelé une seule fois, même demandé deux fois en même temps', async () => {
  ai.apps.lifetime = 1
  await link(camille, 'notion')
  await link(camille, 'gmail')
  ai.apps.lifetime = 3_600
  const answers = await Promise.all([actions('notion'), actions('notion'), actions('notion')])
  expect(answers.map(({ code }) => code)).toEqual([200, 200, 200])
  expect(ai.apps.renewals).toBe(1)
  expect((await actions('gmail')).code).toBe(200)
  expect((await actions('gmail')).code).toBe(200)
  expect(ai.apps.renewals).toBe(2)
})

test('un accès refusé plus tôt que prévu est renouvelé, ou le compte est à relier de nouveau', async () => {
  await link(camille, 'notion')
  ai.apps.access.clear()
  expect((await actions('notion')).code).toBe(200)
  // Annulé dans l'application.
  ai.apps.access.clear()
  ai.apps.refresh.clear()
  expect((await actions('notion')).body.status).toBe('to_relink')
  expect(await accounts()).toEqual([expect.objectContaining({ status: 'to_relink' })])
  expect((await actions('notion')).body.status).toBe('to_relink')
  await link(camille, 'notion')
  expect(await accounts()).toEqual([expect.objectContaining({ status: 'linked' })])
})

test('un CONNECTOR_SECRET changé demande de relier les comptes', async () => {
  await link(camille, 'notion')
  await app.close()
  app = await start({ connectorSecret: 'une-toute-autre-cle-pour-les-tests-seulement' })
  expect((await actions('notion')).body.status).toBe('to_relink')
  await link(camille, 'notion')
  expect((await actions('notion')).code).toBe(200)
})

test('une panne ne change rien au compte, et se dit', async () => {
  await link(camille, 'notion')
  ai.apps.down.add('mcp.notion.com')
  expect(await status(camille, 'GET', '/tool-accounts/notion/actions')).toEqual([502, 'tool_unavailable'])
  expect(await status(louis, 'POST', '/tool-accounts/notion/link')).toEqual([502, 'tool_unavailable'])
  expect(await accounts()).toEqual([expect.objectContaining({ status: 'linked' })])
})

test('liste les actions du compte, chacune comme consultation ou modification', async () => {
  await link(camille, 'notion')
  const { body } = await actions('notion')
  expect(body.actions).toEqual([
    { name: 'notion-search', title: 'Rechercher', description: 'Cherche dans les pages.', changes: false },
    { name: 'notion-fetch', title: 'notion-fetch', description: 'Lit une page.', changes: false },
    { name: 'notion-create-pages', title: 'Créer des pages', description: 'Crée des pages.', changes: true },
    { name: 'notion-nouveaute', title: 'Nouveauté', description: 'Action récente.', changes: true },
  ])
})

test('un outil inactif ne peut pas être relié, même si l’accord vient d’être donné', async () => {
  expect(await status(camille, 'POST', '/tool-accounts/google-sheets/link')).toEqual([409, 'tool_inactive'])
  expect(await status(camille, 'POST', '/tool-accounts/inconnu/link')).toEqual([404, 'not_found'])
  const answer = await decide(await begin(camille, 'notion'))
  await status(camille, 'DELETE', '/tools/notion')
  expect(await finish(camille, answer)).toEqual([410, 'link_expired'])
  expect((await actions('notion')).body.status).toBe('tool_inactive')
  expect(await db.$count(schema.toolAccount)).toBe(0)
})

test('relier demande le droit de lancer, et retirer son compte ne demande que d’être connecté', async () => {
  await link(louis, 'notion', 'louis')
  const answer = await decide(await begin(louis, 'gmail'))
  await restrict(louis, ['READ'])
  expect(await status(louis, 'POST', '/tool-accounts/notion/link')).toEqual([403, 'forbidden'])
  expect(await finish(louis, answer)).toEqual([403, 'forbidden'])
  expect(await status(louis, 'GET', '/tool-accounts/notion/actions')).toEqual([403, 'forbidden'])
  expect(await accounts(louis)).toHaveLength(1)
  expect(await status(louis, 'DELETE', '/tool-accounts/notion')).toEqual([200, 'ok'])
  const nobody = { ...louis, cookie: '' }
  for (const [method, url] of [
    ['GET', '/tool-accounts'],
    ['POST', '/tool-accounts/notion/link'],
    ['GET', '/tool-accounts/notion/actions'],
    ['DELETE', '/tool-accounts/notion'],
  ] as const) {
    expect(await status(nobody, method, url)).toEqual([401, 'signed_out'])
  }
  expect(await finish(nobody, answer)).toEqual([401, 'signed_out'])
})

test('les accès partent avec la personne', async () => {
  await link(louis, 'notion', 'louis')
  await db.delete(schema.user).where(eq(schema.user.id, louis.id))
  expect(await db.$count(schema.toolAccount)).toBe(0)
})
