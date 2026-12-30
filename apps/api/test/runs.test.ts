import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import { MAX_RUNNING } from '../src/runs.ts'
import * as schema from '../src/schema.ts'
import { startFakeAi } from './fake-ai.ts'
import { testConfig, testOptions } from './helpers.ts'
import { clearDatabase, createTeam, devis, relance, type Account } from './team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let ai: Awaited<ReturnType<typeof startFakeAi>>
let app: FastifyInstance
const { headers, createAccount, restrict, call, status, addSpace, addCompetence } = createTeam(() => app, db)
let camille: Account
let space: string
let id: string
let competenceId: string

const start = () =>
  buildApp({ ...options, config: { ...testConfig, trustedProxies: 1, aiTestUrl: ai.url } })
const read = async () => (await call(camille, 'GET', `/assistants/${id}`)).body.assistant
const upload = (account = camille) => status(account, 'POST', `/assistants/${id}/upload`)

async function addConnector(provider: 'anthropic' | 'openai' | 'gemini', name: string, key = 'sk-fleurs-secret-1234') {
  const model = { anthropic: 'claude-essai', openai: 'gpt-essai', gemini: 'gemini-3.6-flash' }[provider]
  await call(camille, 'POST', '/connectors', { name, provider, key, model })
  const { body } = await call(camille, 'GET', '/connectors')
  return (body.connectors as { id: string; name: string }[]).find((row) => row.name === name)!.id
}

/** Lance un travail comme le fait le navigateur, avec un formulaire. */
async function launch(request: string, files: [string, string | Uint8Array<ArrayBuffer>][] = [], account = camille) {
  const form = new FormData()
  form.set('request', request)
  for (const [name, content] of files) form.append('files', new Blob([content]), name)
  const encoded = new Response(form)
  const response = await app.inject({
    method: 'POST',
    url: `/api/assistants/${id}/runs`,
    headers: { ...headers(account.cookie), 'content-type': encoded.headers.get('content-type')! },
    payload: Buffer.from(await encoded.arrayBuffer()),
  })
  return [response.statusCode, response.json().status]
}
const runs = async (account = camille) => (await call(account, 'GET', `/assistants/${id}/runs`)).body.runs
/** Attend la fin du dernier travail. */
const finished = () =>
  vi.waitFor(
    async () => {
      const [last] = await runs()
      expect(last.status).not.toBe('running')
      return last
    },
    { timeout: 5_000, interval: 20 },
  )

beforeAll(async () => {
  ai = await startFakeAi()
})
beforeEach(async () => {
  await clearDatabase(db)
  Object.assign(ai.state, { down: false, cancelled: 0 })
  for (const store of ['skills', 'files', 'containers', 'responses', 'retired', 'environments', 'works'] as const) ai.state[store].clear()
  app = await start()
  camille = await createAccount('camille')
  space = await addSpace(camille)
  competenceId = await addCompetence(camille)
  id = (await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, competenceIds: [competenceId] })).body.id
})
afterEach(() => app.close())
afterAll(async () => {
  await ai.close()
  await options.pool.end()
})

test('sans connecteur, ni envoi ni lancement', async () => {
  expect(await upload()).toEqual([422, 'no_connector'])
  expect(await launch('Un devis')).toEqual([422, 'no_connector'])
})

test('sans compétence, ni téléchargement, ni envoi, ni lancement', async () => {
  const connectorId = await addConnector('anthropic', 'Claude')
  await call(camille, 'PATCH', `/assistants/${id}`, { connectorId })
  await upload()
  await call(camille, 'DELETE', `/competences/${competenceId}`)
  expect((await read()).competences).toEqual([])
  expect(await status(camille, 'GET', `/assistants/${id}/skill`)).toEqual([422, 'no_competence'])
  expect(await upload()).toEqual([422, 'no_competence'])
  expect(await launch('Un devis')).toEqual([422, 'no_competence'])
  expect(await runs()).toEqual([])
})

describe.each([
  ['Claude', 'anthropic'],
  ['ChatGPT', 'openai'],
] as const)('avec %s', (name, provider) => {
  let connectorId: string
  beforeEach(async () => {
    connectorId = await addConnector(provider, name)
    await call(camille, 'PATCH', `/assistants/${id}`, { connectorId })
  })
  const skills = () => [...ai.state.skills.values()]
  const nothingLeft = () =>
    vi.waitFor(() => {
      expect([ai.state.files.size, ai.state.containers.size, ai.state.responses.size]).toEqual(
        // Les fichiers d'un conteneur d'OpenAI disparaissent avec lui, hors de la fausse IA.
        provider === 'openai' ? [expect.any(Number), 0, 0] : [0, 0, 0],
      )
    })

  test('envoie, signale tout changement, puis renvoie sans doublon', async () => {
    expect((await read()).upload).toEqual({ state: 'never', uploadedAt: null })
    expect(await upload()).toEqual([200, 'ok'])
    expect((await read()).upload).toEqual({ state: 'up_to_date', uploadedAt: expect.any(String) })
    expect(skills()[0]!.versions[0]).toContain('Une fleuriste')

    const own = { identity: 'Une photographe', audience: 'Des mariés', priority: 'Vite' }
    const second = await addCompetence(camille, relance)
    await call(camille, 'PUT', '/tools/notion')
    for (const change of [
      () => call(camille, 'PATCH', `/assistants/${id}`, { name: 'Autre nom' }),
      () => call(camille, 'PATCH', `/assistants/${id}`, { description: 'Autre description' }),
      () => call(camille, 'PATCH', `/competences/${competenceId}`, { limits: 'Jamais de remise' }),
      () => call(camille, 'PATCH', `/assistants/${id}`, { competenceIds: [competenceId, second] }),
      () => call(camille, 'PATCH', `/assistants/${id}`, { competenceIds: [second] }),
      () => call(camille, 'PATCH', `/workspaces/${space}`, { context: { answers: own, instructions: null } }),
      () => call(camille, 'PATCH', `/assistants/${id}`, { tools: [{ tool: 'notion', mode: 'read' }] }),
      () => call(camille, 'PATCH', `/assistants/${id}`, { tools: [{ tool: 'notion', mode: 'approve' }] }),
    ]) {
      await change()
      expect((await read()).upload.state).toBe('outdated')
      const { body } = await call(camille, 'GET', `/workspaces/${space}/assistants`)
      expect(body.assistants[0]).toMatchObject({ connectorName: name, app: name, icon: expect.stringMatching(/^<svg /), upload: { state: 'outdated' } })
      expect(await launch('Un devis')).toEqual([409, 'outdated'])
      expect(await upload()).toEqual([200, 'ok'])
      expect((await read()).upload.state).toBe('up_to_date')
    }
    expect(skills()).toHaveLength(1)
    expect(skills()[0]!.versions).toHaveLength(9)
    // Chaque version est complète : le contexte, et le fichier de chaque compétence du moment.
    expect(skills()[0]!.versions[4]).toMatch(/# Chiffrage[^]*Jamais de remise[^]*# Relance de facture[^]*Aucune menace/)
    expect(skills()[0]!.versions.at(-1)).toContain('Une photographe')
    expect(skills()[0]!.versions.at(-1)).not.toContain('# Chiffrage')

    // Changer le nom ou le modèle du connecteur ne demande pas de renvoi.
    await call(camille, 'PATCH', `/connectors/${connectorId}`, { name: 'Renommé' })
    expect((await read()).upload.state).toBe('up_to_date')
  })

  test('recrée l’assistant s’il a été supprimé chez le fournisseur', async () => {
    await upload()
    ai.state.skills.clear()
    await call(camille, 'PATCH', `/assistants/${id}`, { description: 'Autre' })
    expect(await upload()).toEqual([200, 'ok'])
    expect(skills()).toHaveLength(1)
  })

  test('une clé révoquée ou une panne n’efface rien', async () => {
    ai.state.down = true
    expect(await upload()).toEqual([502, 'provider_unavailable'])
    expect((await read()).connector.status).toBe('connected')
    ai.state.down = false
    const { encryptedKey } = (await db.select().from(schema.connector))[0]!
    await db.update(schema.connector).set({ encryptedKey: Buffer.concat([encryptedKey, Buffer.from('x')]) })
    expect(await upload()).toEqual([422, 'invalid_key'])
    expect((await read()).connector.status).toBe('to_check')
  })

  test('remplacer la clé par celle d’un autre compte demande un nouvel envoi', async () => {
    await upload()
    const change = (key: string) => call(camille, 'PATCH', `/connectors/${connectorId}`, { key })
    await change('sk-fleurs-secret-5678')
    expect((await read()).upload.state).toBe('up_to_date')
    await change('sk-atelier-secret-5678')
    expect((await read()).upload.state).toBe('never')
    expect(await upload()).toEqual([200, 'ok'])
  })

  test('lance un travail avec des fichiers, puis rend la réponse et les fichiers produits', async () => {
    expect(await launch('Un devis')).toEqual([409, 'not_uploaded'])
    await upload()
    expect(await launch(' Un devis PAUSE ', [['prix.txt', 'Roses 3 €'], ['été.txt', 'Lys 4 €']])).toEqual([202, 'ok'])
    const run = await finished()
    const skill = skills()[0]!.name
    expect(run).toEqual({
      id: expect.any(String),
      author: 'camille',
      mine: true,
      connectorName: name,
      app: name,
      company: provider === 'anthropic' ? 'Anthropic' : 'OpenAI',
      icon: expect.stringMatching(/^<svg /),
      modelLabel: provider === 'anthropic' ? 'Claude Essai' : 'gpt-essai',
      request: 'Un devis PAUSE',
      status: 'done',
      failure: null,
      answer: `Voici le résultat de ${skill}.`,
      filesSkipped: 0,
      createdAt: expect.any(String),
      finishedAt: expect.any(String),
      actions: [],
      files: [
        expect.objectContaining({ kind: 'input', name: 'prix.txt', size: 11 }),
        expect.objectContaining({ kind: 'input', name: 'été.txt' }),
        expect.objectContaining({ kind: 'output', name: 'résultat (1).txt' }),
      ],
    })
    const file = await app.inject({
      url: `/api/runs/${run.id}/files/${run.files[2].id}`,
      headers: headers(camille.cookie),
    })
    expect(file.body).toBe(`${skill}\nprix.txt: Roses 3 €\nété.txt: Lys 4 €`)
    expect(file.headers).toMatchObject({
      'content-disposition': "attachment; filename*=UTF-8''r%C3%A9sultat%20%281%29.txt",
      'content-type': 'application/octet-stream',
      'x-content-type-options': 'nosniff',
    })
    await nothingLeft()
  })

  test.each([
    ['REFUS', 'refused', 'connected'],
    ['LONG', 'too_long', 'connected'],
    ['CREDIT', 'no_credit', 'connected'],
    ['MODELE', 'model_unavailable', 'to_check'],
    ['INCOMPATIBLE', 'model_unavailable', 'to_check'],
  ])('%s : le travail échoue avec la raison %s', async (request, failure, connectorState) => {
    await upload()
    await launch(request)
    expect(await finished()).toMatchObject({ status: 'failed', failure, answer: null, files: [] })
    expect((await read()).connector.status).toBe(connectorState)
    await nothingLeft()
  })

  test('un assistant supprimé chez le fournisseur est à envoyer de nouveau', async () => {
    await upload()
    ai.state.skills.clear()
    await launch('Un devis')
    expect(await finished()).toMatchObject({ status: 'failed', failure: 'skill_missing' })
    expect((await read()).upload.state).toBe('never')
    expect((await read()).connector.status).toBe('connected')
  })

  test('un fichier trop gros n’est pas gardé, et la réponse est nettoyée', async () => {
    await upload()
    await launch('GROS NUL')
    const run = await finished()
    expect(run).toMatchObject({ status: 'done', filesSkipped: 1 })
    expect(run.answer).toMatch(/\.$/)
    expect(run.files).toHaveLength(1)
  })

  test('supprimer l’assistant ou arrêter le serveur coupe le travail', async () => {
    await upload()
    await launch('ATTENDRE')
    expect(await runs()).toMatchObject([{ status: 'running' }])
    // Laisse la demande arriver jusqu'à l'IA.
    await new Promise((resolve) => setTimeout(resolve, 200))
    const [running] = await runs()
    expect(await status(camille, 'DELETE', `/runs/${running.id}`)).toEqual([409, 'still_running'])
    await app.close()
    // La fausse IA s'aperçoit de la coupure un instant après.
    await vi.waitFor(() => expect(ai.state.cancelled).toBe(1))
    app = await start()
    expect(await runs()).toMatchObject([{ status: 'failed', failure: 'interrupted' }])

    await launch('ATTENDRE')
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(await status(camille, 'DELETE', `/assistants/${id}`)).toEqual([200, 'ok'])
    await vi.waitFor(() => expect(ai.state.cancelled).toBe(2))
    await nothingLeft()
  })
})

describe('avec Gemini, sans envoi', () => {
  beforeEach(async () => {
    const connectorId = await addConnector('gemini', 'Gemini')
    await call(camille, 'PATCH', `/assistants/${id}`, { connectorId })
  })
  const nothingLeft = () =>
    vi.waitFor(() => expect([ai.state.environments.size, ai.state.works.size]).toEqual([0, 0]))

  test('lance la version du moment, avec des fichiers, puis efface tout chez Google', async () => {
    expect(await read()).toMatchObject({
      upload: { state: 'not_needed', uploadedAt: null },
      connector: { app: 'Gemini', company: 'Google', notice: expect.stringContaining('textes et les images') },
    })
    expect(await upload()).toEqual([409, 'not_needed'])
    const second = await addCompetence(camille, relance)
    await call(camille, 'PATCH', `/assistants/${id}`, { name: 'Tout juste renommé', competenceIds: [competenceId, second] })
    expect(await launch('Un devis GROS', [['prix.txt', 'Roses 3 €'], ['prix.txt', 'Lys 4 €']])).toEqual([202, 'ok'])
    const run = await finished()
    expect(run).toMatchObject({ status: 'done', app: 'Gemini', company: 'Google', filesSkipped: 1 })
    expect(run.answer).toMatch(/^Voici le résultat de tout-juste-renomme-/)
    const { id: file } = run.files.find(({ kind }: { kind: string }) => kind === 'output')
    const { body } = await app.inject({ url: `/api/runs/${run.id}/files/${file}`, headers: headers(camille.cookie) })
    expect(body).toContain('prix.txt: Roses 3 €\nprix (2).txt: Lys 4 €')
    await nothingLeft()

    await launch('Un devis SANS FICHIER')
    expect(await finished()).toMatchObject({ status: 'done', files: [] })
    await nothingLeft()
  })

  test.each([
    ['LONG', 'too_long', 'connected'],
    ['MODELE', 'model_unavailable', 'to_check'],
  ])('%s : le travail échoue avec la raison %s', async (request, failure, connectorState) => {
    await launch(request)
    expect(await finished()).toMatchObject({ status: 'failed', failure, files: [] })
    expect((await read()).connector.status).toBe(connectorState)
    await nothingLeft()
  })

  test('supprimer l’assistant arrête le travail et n’en laisse rien', async () => {
    const before = ai.state.cancelled
    await launch('ATTENDRE')
    await vi.waitFor(() => expect(ai.state.works.size).toBe(1))
    await status(camille, 'DELETE', `/assistants/${id}`)
    await nothingLeft()
    expect(ai.state.cancelled).toBe(before + 1)
  })
})

test('un autre connecteur demande un nouvel envoi', async () => {
  const first = await addConnector('anthropic', 'Claude')
  const second = await addConnector('openai', 'ChatGPT')
  await call(camille, 'PATCH', `/assistants/${id}`, { connectorId: first })
  await upload()
  await call(camille, 'PATCH', `/assistants/${id}`, { connectorId: second })
  expect((await read()).upload).toEqual({ state: 'outdated', uploadedAt: null })
  await call(camille, 'PATCH', `/assistants/${id}`, { connectorId: first })
  expect((await read()).upload.state).toBe('up_to_date')
})

describe('avec un assistant envoyé', () => {
  beforeEach(async () => {
    const connectorId = await addConnector('anthropic', 'Claude')
    await call(camille, 'PATCH', `/assistants/${id}`, { connectorId })
    await upload()
  })

  test('deux envois en même temps ne créent pas de doublon', async () => {
    ai.state.skills.clear()
    await db.delete(schema.assistantUpload)
    const results = await Promise.all([upload(), upload()])
    expect(results).toContainEqual([200, 'ok'])
    expect(results).toContainEqual([409, 'upload_running'])
    expect(ai.state.skills.size).toBe(1)
  })

  test('refuse une demande vide, trop longue, ou des fichiers trop nombreux ou trop gros', async () => {
    expect(await launch(' ')).toEqual([400, 'invalid_request'])
    expect(await launch('x'.repeat(10_001))).toEqual([400, 'invalid_request'])
    const six = Array.from({ length: 6 }, (_, index): [string, string] => [`${index}.txt`, 'a'])
    expect(await launch('Un devis', six)).toEqual([400, 'invalid_request'])
    const big = new Uint8Array(10 * 1_024 * 1_024 + 1)
    expect(await launch('Un devis', [['gros.bin', big]])).toEqual([413, 'too_large'])
    const all = Array.from({ length: 6 }, (_, index): [string, Uint8Array<ArrayBuffer>] => [`${index}.bin`, big])
    expect(await launch('Un devis', all)).toEqual([413, 'too_large'])
    expect(await status(camille, 'POST', `/assistants/${id}/runs`, { request: 'Un devis' })).toEqual([400, 'invalid_request'])
    expect(await runs()).toEqual([])
  })

  test('limite les travaux simultanés de l’organisation', async () => {
    const values = { organizationId: camille.organizationId, assistantId: id, request: 'x', connectorName: 'Claude', providerApp: 'Claude', providerCompany: 'Anthropic' }
    await db
      .insert(schema.run)
      .values(Array.from({ length: MAX_RUNNING }, () => ({ ...values, provider: 'anthropic', modelLabel: 'x' })))
    expect(await launch('Un devis')).toEqual([429, 'too_many_runs'])
  })

  test('les résultats restent lisibles sans le connecteur, et « Aujourd’hui » les montre', async () => {
    const before = new Date().toISOString()
    await launch('Un devis')
    await finished()
    const [{ id: connectorId }] = (await call(camille, 'GET', '/connectors')).body.connectors
    await call(camille, 'DELETE', `/connectors/${connectorId}`)
    expect(await runs()).toMatchObject([{ status: 'done', connectorName: 'Claude', app: 'Claude', company: 'Anthropic' }])

    const today = (since: string) => call(camille, 'GET', `/workspaces/${space}/runs?since=${since}`)
    expect((await today(before)).body.runs).toEqual([
      {
        id: expect.any(String),
        assistantId: id,
        assistantName: devis.name,
        request: 'Un devis',
        status: 'done',
        waiting: false,
        createdAt: expect.any(String),
      },
    ])
    expect((await today(new Date(Date.now() + 1_000).toISOString())).body.runs).toEqual([])
  })

  test('chaque action demande son droit, et chacun n’efface que ses travaux', async () => {
    await launch('Un devis')
    const run = await finished()
    const file = `/runs/${run.id}/files/${run.files[0].id}`
    const lea = await createAccount('lea')
    await restrict(lea, ['CREATE', 'DELETE', 'READ', 'WRITE'], camille)
    expect(await upload(lea)).toEqual([403, 'forbidden'])
    expect(await launch('Un devis', [], lea)).toEqual([403, 'forbidden'])
    await restrict(lea, ['CREATE', 'DELETE', 'EXPORT', 'WRITE'])
    const since = new Date().toISOString()
    const reads = [
      ['GET', `/assistants/${id}/runs`],
      ['GET', `/workspaces/${space}/runs?since=${since}`],
      ['GET', file],
      ['DELETE', `/runs/${run.id}`],
    ] as const
    for (const [method, url] of reads) {
      expect(await status(lea, method, url)).toEqual([403, 'forbidden'])
      expect(await status({ cookie: '' }, method, url)).toEqual([401, 'signed_out'])
    }
    expect(await launch('Un devis', [], { ...lea, cookie: '' })).toEqual([401, 'signed_out'])

    await restrict(lea, ['READ', 'EXPORT'])
    expect(await runs(lea)).toMatchObject([{ author: 'camille', mine: false }])
    expect(await status(lea, 'DELETE', `/runs/${run.id}`)).toEqual([403, 'forbidden'])
    expect(await launch('Un autre', [], lea)).toEqual([202, 'ok'])
    const own = await finished()
    expect(await status(lea, 'DELETE', `/runs/${own.id}`)).toEqual([200, 'ok'])
    await restrict(lea, ['READ', 'DELETE'])
    expect(await status(lea, 'DELETE', `/runs/${run.id}`)).toEqual([200, 'ok'])
    expect(await db.$count(schema.runFile)).toBe(0)
  })

  test('une autre organisation n’atteint ni l’envoi ni les travaux', async () => {
    await launch('Un devis')
    const run = await finished()
    const hugo = await createAccount('hugo')
    expect(await upload(hugo)).toEqual([404, 'not_found'])
    expect(await launch('Un devis', [], hugo)).toEqual([404, 'not_found'])
    expect(await status(hugo, 'GET', `/assistants/${id}/runs`)).toEqual([404, 'not_found'])
    expect(await status(hugo, 'GET', `/runs/${run.id}/files/${run.files[0].id}`)).toEqual([404, 'not_found'])
    expect(await status(hugo, 'DELETE', `/runs/${run.id}`)).toEqual([404, 'not_found'])
    const since = new Date(0).toISOString()
    expect((await call(hugo, 'GET', `/workspaces/${space}/runs?since=${since}`)).body.runs).toEqual([])
  })

  test('le résultat reste quand son auteur supprime son compte', async () => {
    await launch('Un devis')
    await finished()
    await db.update(schema.run).set({ userId: null }).where(eq(schema.run.assistantId, id))
    expect(await runs()).toMatchObject([{ author: null, mine: false }])
  })
})
