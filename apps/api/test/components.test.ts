import { readFile } from 'node:fs/promises'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { buildApp } from '../src/app.ts'
import { MAX_COMPONENTS } from '../src/components.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { startFakeAi } from './fake-ai.ts'
import { testConfig, testOptions } from './helpers.ts'
import { clearDatabase, createTeam, devis, relance, type Account } from './team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let ai: Awaited<ReturnType<typeof startFakeAi>>
let app: FastifyInstance
let seen: string[]
const { headers, createAccount, restrict, call: rawCall, addSpace, addCompetence } = createTeam(() => app, db)
const call = async (...args: Parameters<typeof rawCall>) => {
  const answer = await rawCall(...args)
  seen.push(JSON.stringify(answer.body))
  return answer
}
const status = async (...args: Parameters<typeof rawCall>) => {
  const { code, body } = await call(...args)
  return [code, body.status]
}
const template = await readFile(new URL('../src/modele-composant.js', import.meta.url), 'utf8')
const moreHosts = template.replace(`['api.exemple.test']`, `['api.exemple.test', 'fichiers.exemple.test']`)
const key = 'sk-fleurs-secret-1234'
const link = { name: 'Boutique', provider: 'installe:exemple', key, model: 'exemple-1' }
let camille: Account

const preview = async (source: string, account = camille) =>
  (await call(account, 'POST', '/components/preview', { source })).body
async function install(source = template, account = camille) {
  const { component } = await preview(source, account)
  return status(account, 'PUT', `/components/${component.slug}`, { source, fingerprint: component.fingerprint })
}
const listed = async (account = camille) =>
  (await call(account, 'GET', '/components')).body.components as { app: string; provider: string; slug: string | null }[]
const connectors = async (account = camille) => (await call(account, 'GET', '/connectors')).body.connectors

/** Assistant relié à un connecteur de l'IA d'exemple. */
async function prepare() {
  await install()
  expect(await status(camille, 'POST', '/connectors', link)).toEqual([200, 'ok'])
  const [{ id: connectorId }] = await connectors()
  const space = await addSpace(camille)
  const competenceIds = [await addCompetence(camille), await addCompetence(camille, relance)]
  const { id } = (await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, connectorId, competenceIds })).body
  return { id: id as string, connectorId: connectorId as string }
}
async function launch(id: string, request: string) {
  const form = new FormData()
  form.set('request', request)
  form.append('files', new Blob(['Roses 3 €']), 'prix.txt')
  const encoded = new Response(form)
  const response = await app.inject({
    method: 'POST',
    url: `/api/assistants/${id}/runs`,
    headers: { ...headers(camille.cookie), 'content-type': encoded.headers.get('content-type')! },
    payload: Buffer.from(await encoded.arrayBuffer()),
  })
  return [response.statusCode, response.json().status]
}
const runs = async (id: string) => (await call(camille, 'GET', `/assistants/${id}/runs`)).body.runs
const finished = (id: string) =>
  vi.waitFor(
    async () => {
      const [last] = await runs(id)
      expect(last.status).not.toBe('running')
      return last
    },
    { timeout: 15_000, interval: 50 },
  )

beforeAll(async () => {
  ai = await startFakeAi()
})
beforeEach(async () => {
  await clearDatabase(db)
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
  expect(seen.join('\n')).not.toMatch(/secret-/)
})
afterAll(async () => {
  await ai.close()
  await options.pool.end()
})

test('montre ce que le composant pourra joindre avant de l’installer', async () => {
  expect(await preview(template)).toEqual({
    status: 'ok',
    component: {
      slug: 'exemple',
      app: 'Exemple',
      company: 'Exemple SA',
      icon: expect.stringMatching(/^<svg /),
      keyUrl: 'https://exemple.test/cles',
      hosts: ['api.exemple.test'],
      notice: 'Exemple ne lit que les fichiers texte.',
      fingerprint: expect.any(String),
      replaces: false,
      addedHosts: [],
    },
  })
  expect(await db.$count(schema.component)).toBe(0)

  const { component } = await preview(template)
  const accepted = { source: template, fingerprint: component.fingerprint }
  // Un autre fichier que celui qui a été montré.
  expect(await status(camille, 'PUT', '/components/exemple', { ...accepted, source: moreHosts })).toEqual([409, 'changed'])
  expect(await status(camille, 'PUT', '/components/autre', accepted)).toEqual([409, 'changed'])
  expect(await status(camille, 'PUT', '/components/exemple', accepted)).toEqual([200, 'ok'])
  expect((await listed()).map(({ app }) => app)).toEqual(['ChatGPT', 'Claude', 'Exemple', 'Gemini'])
  expect((await listed())[2]).toEqual({
    provider: 'installe:exemple',
    slug: 'exemple',
    app: 'Exemple',
    company: 'Exemple SA',
    icon: expect.stringMatching(/^<svg /),
    keyUrl: 'https://exemple.test/cles',
    notice: 'Exemple ne lit que les fichiers texte.',
    hosts: ['api.exemple.test'],
    installedAt: expect.any(String),
    connectors: 0,
    assistants: 0,
  })
})

test('refuse un fichier invalide ou trop gros, et dit pourquoi', async () => {
  const wrong = template.replace(`company: 'Exemple SA',`, '')
  expect(await preview('bonjour à tous')).toEqual({ status: 'invalid_component', problem: 'not_loadable' })
  expect(await preview(wrong)).toEqual({ status: 'invalid_component', problem: 'missing_field', field: 'company' })
  expect(await status(camille, 'POST', '/components/preview', { source: 'é'.repeat(600_000) })).toEqual([413, 'too_large'])
  expect(await status(camille, 'POST', '/components/preview', { source: '' })).toEqual([400, 'invalid_request'])
  expect(await db.$count(schema.component)).toBe(0)
})

test('limite le nombre de composants, sans empêcher un remplacement', async () => {
  await install()
  const [row] = await db.select().from(schema.component)
  await db
    .insert(schema.component)
    .values(Array.from({ length: MAX_COMPONENTS - 1 }, (_, index) => ({ ...row!, slug: `autre-${index}` })))
  expect(await install(template.replace(`id: 'exemple'`, `id: 'nouveau'`))).toEqual([422, 'too_many_components'])
  expect(await install()).toEqual([200, 'ok'])
})

test('un connecteur installé sert comme une IA fournie, jusqu’au résultat', { timeout: 15_000 }, async () => {
  const { id } = await prepare()
  expect(await connectors()).toMatchObject([
    { name: 'Boutique', app: 'Exemple', icon: expect.stringMatching(/^<svg /), installed: true, modelLabel: 'Modèle exemple-1', status: 'connected' },
  ])
  const { assistant } = (await call(camille, 'GET', `/assistants/${id}`)).body
  expect(assistant).toMatchObject({
    upload: { state: 'not_needed' },
    connector: { app: 'Exemple', company: 'Exemple SA', installed: true, notice: 'Exemple ne lit que les fichiers texte.' },
  })
  expect(await launch(id, 'Un devis')).toEqual([202, 'ok'])
  const run = await finished(id)
  expect(run).toMatchObject({ status: 'done', app: 'Exemple', company: 'Exemple SA', filesSkipped: 0 })
  expect(run.answer).toMatch(/^Voici le résultat de devis-de-mariage-/)
  const output = run.files.find(({ kind }: { kind: string }) => kind === 'output')
  const file = await app.inject({ url: `/api/runs/${run.id}/files/${output.id}`, headers: headers(camille.cookie) })
  expect(file.body).toContain('prix.txt: Roses 3 €')
  // Un composant ne reçoit qu'un texte : il contient l'assistant et toutes ses compétences.
  const { consignes } = JSON.parse(ai.state.seen.findLast(({ path, body }) => path.endsWith('/travaux') && body)!.body)
  expect(consignes).toMatch(/^---\nname: devis-de-mariage-[^]*# Chiffrage[^]*Aucun prix inventé[^]*# Relance de facture[^]*Aucune menace/)

})

test('les refus de l’IA sont expliqués, et un fichier trop gros est laissé', { timeout: 15_000 }, async () => {
  const { id } = await prepare()
  await launch(id, 'REFUS')
  expect(await finished(id)).toMatchObject({ status: 'failed', failure: 'refused' })
  await launch(id, 'CREDIT')
  expect(await finished(id)).toMatchObject({ status: 'failed', failure: 'no_credit' })
  await launch(id, 'GROS')
  expect(await finished(id)).toMatchObject({ status: 'done', filesSkipped: 1 })
  expect(await status(camille, 'POST', '/connectors', { ...link, name: 'Autre', key: 'cle-refusee' })).toEqual([422, 'invalid_key'])
})

test('un composant défaillant fait échouer son travail et rien d’autre', async () => {
  const { id } = await prepare()
  await install(template.replace('const joints = []', 'inconnu()'))
  await launch(id, 'Un devis')
  expect(await finished(id)).toMatchObject({ status: 'failed', failure: 'component_error' })
  expect(await status(camille, 'GET', '/connectors')).toEqual([200, 'ok'])
})

test('un remplacement garde les connecteurs, sauf si une adresse s’ajoute', async () => {
  const { id, connectorId } = await prepare()
  await install(template.replace(`app: 'Exemple'`, `app: 'Exemple 2'`))
  expect(await connectors()).toMatchObject([{ status: 'connected', app: 'Exemple 2' }])

  const { component } = await preview(moreHosts)
  expect(component).toMatchObject({ replaces: true, addedHosts: ['fichiers.exemple.test'] })
  await install(moreHosts)
  expect(await connectors()).toMatchObject([{ status: 'key_to_renew' }])
  ai.state.seen.length = 0
  const modelsOf = () => status(camille, 'POST', '/connectors/models', { connectorId })
  expect(await modelsOf()).toEqual([409, 'key_to_renew'])
  expect(await status(camille, 'POST', `/connectors/${connectorId}/check`)).toEqual([409, 'key_to_renew'])
  expect(await status(camille, 'PATCH', `/connectors/${connectorId}`, { model: 'exemple-2' })).toEqual([409, 'key_to_renew'])
  expect(await launch(id, 'Un devis')).toEqual([409, 'key_to_renew'])
  // L'ancienne clé n'est partie nulle part.
  expect(ai.state.seen).toEqual([])

  expect(await status(camille, 'PATCH', `/connectors/${connectorId}`, { key })).toEqual([200, 'ok'])
  expect(await connectors()).toMatchObject([{ status: 'connected' }])
  expect(await modelsOf()).toEqual([200, 'ok'])
  // Une adresse de moins ne demande rien.
  await install()
  expect(await connectors()).toMatchObject([{ status: 'connected' }])
})

test('retirer un composant garde tout, et le remettre suffit à reprendre', async () => {
  const { id, connectorId } = await prepare()
  await launch(id, 'Un devis')
  await finished(id)
  await launch(id, 'ATTENDRE')
  expect((await listed())[2]).toMatchObject({ connectors: 1, assistants: 1 })
  expect(await status(camille, 'DELETE', '/components/exemple')).toEqual([200, 'ok'])
  expect(await status(camille, 'DELETE', '/components/exemple')).toEqual([404, 'not_found'])

  // Le travail en cours continue avec l'ancienne version.
  expect((await runs(id))[0]).toMatchObject({ status: 'running' })
  expect((await runs(id))[1]).toMatchObject({ status: 'done', app: 'Exemple', company: 'Exemple SA' })
  expect(await connectors()).toMatchObject([{ app: 'Exemple', icon: null, installed: false, status: 'unsupported', assistants: 1 }])
  const choices = (await call(camille, 'GET', '/connectors/choices')).body.connectors
  expect(choices).toMatchObject([{ status: 'unsupported' }])
  expect((await call(camille, 'GET', `/assistants/${id}`)).body.assistant.connector).toMatchObject({ app: 'Exemple', status: 'unsupported' })
  expect(await launch(id, 'Un devis')).toEqual([409, 'unsupported'])
  for (const [method, url, payload] of [
    ['POST', `/assistants/${id}/upload`],
    ['POST', `/connectors/${connectorId}/check`],
    ['POST', '/connectors/models', { connectorId }],
    ['PATCH', `/connectors/${connectorId}`, { name: 'Autre' }],
  ] as const) {
    expect(await status(camille, method, url, payload)).toEqual([409, 'unsupported'])
  }

  await install()
  expect(await connectors()).toMatchObject([{ status: 'connected' }])
  await status(camille, 'DELETE', '/components/exemple')
  expect(await status(camille, 'DELETE', `/connectors/${connectorId}`)).toEqual([200, 'ok'])
})

test('seul un ADMIN gère les composants', async () => {
  const { component } = await preview(template)
  const lea = await createAccount('lea')
  await restrict(lea, ['CREATE', 'DELETE', 'EXPORT', 'IMPORT', 'READ', 'WRITE'], camille)
  for (const [method, url, payload] of [
    ['GET', '/components'],
    ['GET', '/components/template'],
    ['POST', '/components/preview', { source: template }],
    ['PUT', '/components/exemple', { source: template, fingerprint: component.fingerprint }],
    ['DELETE', '/components/exemple'],
  ] as const) {
    expect(await status({ cookie: '' }, method, url, payload)).toEqual([401, 'signed_out'])
    expect(await status(lea, method, url, payload)).toEqual([403, 'forbidden'])
  }
  const file = await app.inject({ url: '/api/components/template', headers: headers(camille.cookie) })
  expect(file.body).toBe(template)
  expect(file.headers['content-disposition']).toBe('attachment; filename="modele-composant.js"')
})

test('une autre organisation ne voit, n’utilise ni ne retire un composant', async () => {
  await install()
  const hugo = await createAccount('hugo')
  expect((await listed(hugo)).map(({ provider }) => provider)).not.toContain('installe:exemple')
  expect((await preview(template, hugo)).component.replaces).toBe(false)
  expect(await status(hugo, 'POST', '/connectors', link)).toEqual([422, 'unknown_provider'])
  const asked = { provider: link.provider, key }
  expect(await status(hugo, 'POST', '/connectors/models', asked)).toEqual([422, 'unknown_provider'])
  expect(await status(hugo, 'DELETE', '/components/exemple')).toEqual([404, 'not_found'])
  await install(template.replace(`app: 'Exemple'`, `app: 'Le mien'`), hugo)
  expect((await listed())[2]).toMatchObject({ app: 'Exemple' })
})

test('un composant installé ne prend pas la place d’une IA fournie', async () => {
  await install(template.replace(`id: 'exemple'`, `id: 'anthropic'`).replace(`app: 'Exemple'`, `app: 'Claude'`))
  const both = (await listed()).filter(({ app }) => app === 'Claude')
  expect(both.map(({ provider }) => provider).sort()).toEqual(['anthropic', 'installe:anthropic'])
  await status(camille, 'POST', '/connectors', { name: 'Vrai', provider: 'anthropic', key, model: 'claude-essai' })
  expect(await connectors()).toMatchObject([{ app: 'Claude', installed: false }])
})
