import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import { loadProviders, PROVIDERS } from '../src/providers/index.ts'
import type { Failure } from '../src/providers/provider.ts'
import { buildAssistantSkill } from '../src/skill.ts'
import { startFakeAi } from './fake-ai.ts'
import { testConfig, testOptions } from './helpers.ts'
import { chiffrage, clearDatabase, createTeam, devis, relance } from './team.ts'

const extra = new URL('./providers/', import.meta.url)
const provided = await loadProviders(PROVIDERS)
const skill = buildAssistantSkill({ id: 'x'.repeat(8), name: 'Devis', description: 'Un devis', context: '', competences: [chiffrage, relance], tools: [] })

let ai: Awaited<ReturnType<typeof startFakeAi>>
beforeAll(async () => {
  ai = await startFakeAi()
})
afterAll(() => ai.close())

test('Claude, ChatGPT et Gemini sont fournis', () => {
  expect([...provided.values()].map(({ app }) => app).sort()).toEqual(['ChatGPT', 'Claude', 'Gemini'])
})

test('un composant incomplet ou en double empêche le démarrage, et dit lequel', async () => {
  await expect(loadProviders(new URL('./providers-invalid/', import.meta.url))).rejects.toThrow(
    'Composant « sans-nom » : « company » absent.',
  )
  await expect(loadProviders(PROVIDERS, PROVIDERS)).rejects.toThrow(/en double/)
})

// Les mêmes contrôles pour chaque IA fournie, y compris celles qui viendront.
describe.each([...provided.values()])('contrat de $app', (component) => {
  const open = (key = 'sk-fleurs-secret-1234') =>
    component.open({ key, testUrl: ai.url, onCleanupError: (error) => expect.fail(String(error)) })
  const failureOf = (action: Promise<unknown>) => action.then(() => 'ok', (error: { failure: Failure }) => error.failure)

  test('se présente', () => {
    expect(component.keyUrl).toMatch(/^https:\/\//)
    expect(open().storage !== undefined).toBe(component.keepsAssistants)
  })

  test('liste des modèles, et explique une clé refusée', async () => {
    const models = await open().listModels()
    expect(models.length).toBeGreaterThan(0)
    for (const model of models) expect(model).toEqual({ id: expect.any(String), label: expect.any(String) })
    expect(await failureOf(open('cle-refusee').listModels())).toBe('invalid_key')
  })

  test('lance un assistant, rend réponse et fichiers, et explique un échec', async () => {
    const provider = open()
    const [model] = await provider.listModels()
    const remote = await provider.storage?.upload(skill)
    if (remote) expect(await provider.storage!.exists(remote.remoteId)).toBe(true)
    const run = (request: string, signal = new AbortController().signal) =>
      provider.run({
        model: model!.id,
        skill: { ...skill, ...(remote && { remote }) },
        request,
        files: [{ name: 'prix.txt', content: Buffer.from('3 €') }],
        signal,
      })
    const output = await run('Un devis')
    expect(output).toMatchObject({ answer: 'Voici le résultat de devis.', filesSkipped: 0 })
    expect(output.files.map(({ name, content }) => [name, content.toString()])).toEqual([
      ['résultat (1).txt', 'devis\nprix.txt: 3 €'],
    ])
    expect(await failureOf(run('LONG'))).toBe('too_long')
    expect(await failureOf(run('MODELE'))).toBe('model_unavailable')
    expect(await failureOf(run('ATTENDRE', AbortSignal.timeout(200)))).toBe('interrupted')
  })
})

describe('une IA fictive, ajoutée sans modifier l’application', () => {
  const options = testOptions()
  const db = createDatabase(options.pool)
  let app: FastifyInstance
  const { headers, createAccount, call, status, addSpace, addCompetence } = createTeam(() => app, db)
  beforeEach(async () => {
    await clearDatabase(db)
    app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 }, extraProviders: extra })
  })
  afterEach(() => app.close())
  afterAll(() => options.pool.end())

  test('se choisit, se lance sans envoi et rend un résultat', async () => {
    const camille = await createAccount('camille')
    const { body } = await call(camille, 'GET', '/components')
    expect(body.components.map(({ app }: { app: string }) => app)).toEqual(['ChatGPT', 'Claude', 'Fictive', 'Gemini'])
    const created = { name: 'Oui', provider: 'fictive', key: 'cle', model: 'fictive-1' }
    expect(await status(camille, 'POST', '/connectors', created)).toEqual([200, 'ok'])
    const [{ id: connectorId }] = (await call(camille, 'GET', '/connectors/choices')).body.connectors
    const space = await addSpace(camille)
    const { id } = (await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, connectorId, competenceIds: [await addCompetence(camille)] })).body
    const { assistant } = (await call(camille, 'GET', `/assistants/${id}`)).body
    expect(assistant.upload).toEqual({ state: 'not_needed', uploadedAt: null })
    expect(assistant.connector).toMatchObject({ app: 'Fictive', company: 'Société Fictive', notice: 'Fictive ne répond que par oui.' })
    const cards = (await call(camille, 'GET', `/workspaces/${space}/assistants`)).body.assistants
    expect(cards).toMatchObject([{ upload: { state: 'not_needed' } }])
    expect(await status(camille, 'POST', `/assistants/${id}/upload`)).toEqual([409, 'not_needed'])

    const form = new FormData()
    form.set('request', 'Un devis')
    const encoded = new Response(form)
    const launched = await app.inject({
      method: 'POST',
      url: `/api/assistants/${id}/runs`,
      headers: { ...headers(camille.cookie), 'content-type': encoded.headers.get('content-type')! },
      payload: Buffer.from(await encoded.arrayBuffer()),
    })
    expect(launched.statusCode).toBe(202)
    await vi.waitFor(async () => {
      const [run] = (await call(camille, 'GET', `/assistants/${id}/runs`)).body.runs
      expect(run).toMatchObject({ status: 'done', app: 'Fictive', company: 'Société Fictive' })
      expect(run.answer).toMatch(/^Oui à « Un devis » pour devis-de-mariage-/)
      expect(run.files).toMatchObject([{ name: 'consignes.md' }])
    })
  })
})
