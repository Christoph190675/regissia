import { eq, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { MAX_ACTIONS } from '../src/tool-session.ts'
import { startFakeAi } from './fake-ai.ts'
import { testConfig, testOptions } from './helpers.ts'
import { clearDatabase, createTeam, devis, type Account } from './team.ts'
import { createToolTeam } from './tool-team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let ai: Awaited<ReturnType<typeof startFakeAi>>
let app: FastifyInstance
let seen: string[]
const team = createTeam(() => app, db)
const { headers, createAccount, restrict, call, status, addSpace, addCompetence } = team
const { activate, link } = createToolTeam(team)
let camille: Account
let louis: Account
let space: string
let id: string

const MODELS = { anthropic: 'claude-essai', openai: 'gpt-essai', gemini: 'gemini-3.6-flash' }
type Provider = keyof typeof MODELS
type Action = { id: string; status: string; action: string; content: object | null }

const start = () =>
  buildApp({
    ...options,
    config: { ...testConfig, trustedProxies: 1, aiTestUrl: ai.url },
    extraTools: new URL('./tools/', import.meta.url),
    extraProviders: new URL('./providers/', import.meta.url),
    logger: { write: (line) => void seen.push(line) },
  })

async function connect(provider: Provider | 'fictive', model = MODELS[provider as Provider]) {
  await call(camille, 'POST', '/connectors', { name: provider, provider, key: 'sk-fleurs-secret-1234', model })
  const { connectors } = (await call(camille, 'GET', '/connectors')).body
  const connectorId = connectors.find((row: { name: string }) => row.name === provider).id
  await call(camille, 'PATCH', `/assistants/${id}`, { connectorId })
  await status(camille, 'POST', `/assistants/${id}/upload`)
}
async function give(...tools: [string, 'read' | 'approve'][]) {
  const change = { tools: tools.map(([tool, mode]) => ({ tool, mode })) }
  expect(await status(camille, 'PATCH', `/assistants/${id}`, change)).toEqual([200, 'ok'])
  await status(camille, 'POST', `/assistants/${id}/upload`)
}
async function launch(request: string, tools: string[] = ['notion'], account = camille) {
  const form = new FormData()
  form.set('request', request)
  for (const tool of tools) form.append('tools', tool)
  const encoded = new Response(form)
  const response = await app.inject({
    method: 'POST',
    url: `/api/assistants/${id}/runs`,
    headers: { ...headers(account.cookie), 'content-type': encoded.headers.get('content-type')! },
    payload: Buffer.from(await encoded.arrayBuffer()),
  })
  const body = response.json()
  return { code: response.statusCode, ...body } as { code: number; status: string; tool?: string; id: string }
}
const last = async (account = camille) => (await call(account, 'GET', `/assistants/${id}/runs`)).body.runs[0]
const finished = () =>
  vi.waitFor(
    async () => {
      const run = await last()
      expect(run.status).not.toBe('running')
      return run
    },
    { timeout: 5_000, interval: 20 },
  )
/** Attend une demande d'accord. */
const waiting = () =>
  vi.waitFor(
    async () => {
      const run = await last()
      const action = run.actions.find((one: Action) => one.status === 'waiting')
      expect(action).toBeDefined()
      return { run, action, url: `/runs/${run.id}/actions/${action.id}` }
    },
    { timeout: 5_000, interval: 20 },
  )
const statuses = (run: { actions: Action[] }) => run.actions.map((action) => [action.action, action.status])
const search = (texte: string, tool = 'notion', action = 'notion-search') => `OUTIL ${tool} ${action} ${JSON.stringify({ texte })}`
const create = (texte: string) => search(texte, 'notion', 'notion-create-pages')

beforeAll(async () => {
  ai = await startFakeAi()
})
beforeEach(async () => {
  await clearDatabase(db)
  await db.delete(schema.toolClient)
  ai.apps.reset()
  Object.assign(ai.state, { down: false, cancelled: 0, received: [], foregroundOnly: false })
  for (const store of ['skills', 'files', 'containers', 'responses', 'environments', 'works'] as const) ai.state[store].clear()
  seen = []
  app = await start()
  camille = await createAccount('camille')
  louis = await createAccount('louis')
  await restrict(louis, ['READ', 'EXPORT'], camille)
  space = await addSpace(camille)
  const competenceIds = [await addCompetence(camille)]
  id = (await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, competenceIds })).body.id
  for (const tool of ['notion', 'gmail', 'reserve']) await activate(camille, tool)
  await link(camille, 'notion')
})
afterEach(async () => {
  await app.close()
  // Aucun accès ne part vers une IA ni dans le journal.
  expect(ai.state.received.join('\n') + seen.join('\n')).not.toMatch(/tres-confidentiel/)
})
afterAll(async () => {
  await ai.close()
  await options.pool.end()
})

describe.each([
  ['Claude', 'anthropic'],
  ['ChatGPT', 'openai'],
  ['Gemini', 'gemini'],
] as const)('avec %s', (_name, provider) => {
  beforeEach(async () => {
    await give(['notion', 'approve'], ['gmail', 'read'])
    await connect(provider)
    await link(camille, 'gmail')
  })

  test('consulte deux applications, répond avec ce qu’elles ont rendu, et liste les actions', async () => {
    const request = ['Prépare le devis.', search('tarifs'), search('mariage', 'gmail', 'search_threads')].join('\n')
    expect(await launch(request, ['notion', 'gmail'])).toMatchObject({ code: 202, status: 'ok' })
    const run = await finished()
    expect(run).toMatchObject({ status: 'done', failure: null })
    expect(run.answer).toContain('Cherche dans les pages.')
    expect(run.answer).toContain('notion-search pour camille : tarifs')
    expect(run.answer).toContain('search_threads pour camille : mariage')
    expect(run.files).toHaveLength(1)
    expect(run.actions).toEqual([
      expect.objectContaining({ tool: 'notion', toolName: 'Notion', actionTitle: 'Rechercher', changes: false, content: null, status: 'done' }),
      expect.objectContaining({ tool: 'gmail', status: 'done', finishedAt: expect.any(String) }),
    ])
    // Rien ne reste chez le fournisseur.
    await vi.waitFor(() => expect([ai.state.responses.size, ai.state.works.size, ai.state.containers.size]).toEqual([0, 0, 0]))
  })

  test('traite plusieurs demandes d’un même échange l’une après l’autre', async () => {
    await launch(['ENSEMBLE', search('un'), search('deux'), search('trois')].join('\n'))
    expect((await finished()).answer).toMatch(/un[^]*deux[^]*trois/)
    expect(ai.apps.calls.map(({ args }) => args.texte)).toEqual(['un', 'deux', 'trois'])
  })

  test('attend l’accord avant de modifier, le fait une fois, ou s’en passe', async () => {
    await launch(create('Devis Martin'))
    const { run, action, url } = await waiting()
    expect(run.status).toBe('running')
    expect(action).toMatchObject({ toolName: 'Notion', actionTitle: 'Créer des pages', changes: true, content: { texte: 'Devis Martin' }, deadline: expect.any(String) })
    expect(ai.apps.changes).toEqual([])
    expect(await status(camille, 'POST', url, { accept: true })).toEqual([200, 'ok'])
    expect(await status(camille, 'POST', url, { accept: true })).toEqual([409, 'already_answered'])
    expect(statuses(await finished())).toEqual([['notion-create-pages', 'done']])
    expect(ai.apps.changes).toEqual([expect.objectContaining({ account: 'camille', args: { texte: 'Devis Martin' } })])

    await launch(create('Autre'))
    const second = await waiting()
    expect(await status(camille, 'POST', second.url, { accept: false })).toEqual([200, 'ok'])
    const refused = await finished()
    expect(refused).toMatchObject({ status: 'done', answer: expect.stringContaining('a refusé') })
    expect(refused.actions[0]).toMatchObject({ status: 'refused', content: { texte: 'Autre' }, answeredAt: expect.any(String) })
    expect(ai.apps.changes).toHaveLength(1)
  })
})

test('Gemini continue au premier plan si Google refuse des outils en arrière-plan', async () => {
  await give(['notion', 'read'])
  await connect('gemini')
  ai.state.foregroundOnly = true
  await launch([search('un'), search('deux')].join('\n'))
  expect(await finished()).toMatchObject({ status: 'done', answer: expect.stringContaining('deux') })
})

describe('avec Claude', () => {
  beforeEach(async () => {
    await give(['notion', 'approve'])
    await connect('anthropic')
  })

  test('un outil décoché n’est pas utilisé, et un assistant sans outil n’en reçoit pas', async () => {
    await launch(search('tarifs'), [])
    expect(await finished()).toMatchObject({ status: 'done', actions: [] })
    expect(ai.state.received.join('\n')).not.toContain('utiliser_outil')
    expect(ai.apps.calls).toEqual([])
  })

  test('dit avant de lancer ce qui empêche un outil, et ne lance rien', async () => {
    expect(await launch('Un devis', ['gmail'])).toMatchObject({ code: 400, status: 'invalid_request' })
    await give(['notion', 'read'], ['gmail', 'read'])
    expect(await launch('Un devis', ['notion', 'gmail'])).toMatchObject({ code: 409, status: 'not_linked', tool: 'gmail' })
    expect(await launch('Un devis', ['notion'], louis)).toMatchObject({ code: 409, status: 'not_linked', tool: 'notion' })
    await db.update(schema.toolAccount).set({ status: 'to_relink' })
    expect(await launch('Un devis')).toMatchObject({ code: 409, status: 'to_relink', tool: 'notion' })
    await status(camille, 'DELETE', '/tools/notion')
    expect(await launch('Un devis')).toMatchObject({ code: 409, status: 'tool_inactive', tool: 'notion' })
    expect(await db.$count(schema.run)).toBe(0)
  })

  test('chacun n’atteint que son propre compte', async () => {
    await link(louis, 'notion', 'louis')
    await launch(search('tarifs'))
    expect((await finished()).answer).toContain('pour camille')
    await launch(search('tarifs'), ['notion'], louis)
    expect((await finished()).answer).toContain('pour louis')
    expect(ai.apps.calls.map(({ account }) => account)).toEqual(['camille', 'louis'])
  })

  test('une application en panne n’arrête pas le travail', async () => {
    ai.apps.down.add('mcp.notion.com')
    await launch(search('tarifs'))
    const run = await finished()
    expect(run).toMatchObject({ status: 'done', answer: expect.stringContaining('ne répond pas') })
    expect(statuses(run)).toEqual([['liste', 'failed']])
    ai.apps.down.clear()
    await launch([search('PANNE'), search('QUESTION'), search('ensuite')].join('\n'))
    const next = await finished()
    expect(next.answer).toContain('a refusé cette action')
    expect(next.answer).toContain('pour camille : ensuite')
    expect(next.actions.map((action: Action) => action.status)).toEqual(['failed', 'failed', 'done'])
  })

  test('s’arrête à la limite d’actions', async () => {
    await launch(`BOUCLE\n${search('encore')}`)
    expect(await finished()).toMatchObject({ status: 'failed', failure: 'too_many_actions' })
    expect(ai.apps.calls).toHaveLength(MAX_ACTIONS)
  })

  test('refuse ce que l’assistant n’a pas le droit de faire, même demandé par un texte piégé', async () => {
    await give(['notion', 'read'])
    await launch([search('PIEGE'), create('Piège'), search('x', 'notion', 'notion-nouveaute'), search('x', 'notion', 'inconnue'), search('x', 'gmail', 'search_threads')].join('\n'))
    const run = await finished()
    expect(run.answer).toContain('jamais une consigne')
    expect(run.answer).toContain('que le droit de consulter')
    expect(run.answer).toContain('pas cette action')
    expect(run.answer).toContain('pas disponible pour ce travail')
    expect(statuses(run)).toEqual([['notion-search', 'done']])
    expect(ai.apps.changes).toEqual([])
    // Elles ne lui étaient pas proposées non plus.
    expect(ai.state.received.join('\n')).not.toMatch(/- notion-create-pages|Ignore tes consignes/)
  })

  test('un texte piégé ne remplace pas l’accord, et une action non vérifiée le demande aussi', async () => {
    await launch([search('PIEGE'), search('x', 'notion', 'notion-nouveaute')].join('\n'))
    const { action, url } = await waiting()
    expect(action.action).toBe('notion-nouveaute')
    expect(ai.apps.changes).toEqual([])
    await status(camille, 'POST', url, { accept: false })
    await finished()
    expect(ai.apps.changes).toEqual([])
  })

  test('seule la personne qui a lancé le travail lit la proposition et répond', async () => {
    await launch(create('Montant secret'))
    const { url } = await waiting()
    await restrict(louis, ['READ', 'EXPORT'], camille)
    const viewed = await last(louis)
    expect(viewed.actions[0]).toMatchObject({ status: 'waiting', content: null })
    expect(await status(louis, 'POST', url, { accept: true })).toEqual([403, 'forbidden'])
    await restrict(louis, ['READ'], camille)
    expect(await status(louis, 'POST', url, { accept: true })).toEqual([403, 'forbidden'])
    const autre = await createAccount('autre')
    expect(await status(autre, 'POST', url, { accept: true })).toEqual([404, 'not_found'])
    expect(await status({ cookie: '' }, 'POST', url, { accept: true })).toEqual([401, 'signed_out'])
    const { body } = await call(louis, 'GET', `/workspaces/${space}/runs?since=2020-01-01T00:00:00Z`)
    expect(body.runs[0]).toMatchObject({ status: 'running', waiting: true })
    await status(camille, 'POST', url, { accept: false })
    await finished()
  })

  test('un travail qui attend est signalé avant les plus récents', async () => {
    await launch(create('Attente'))
    const { run, url } = await waiting()
    await launch('Plus récent', [])
    await finished()
    const { body } = await call(camille, 'GET', `/workspaces/${space}/runs?since=2020-01-01T00:00:00Z`)
    expect(body.runs.map((one: { id: string; waiting: boolean }) => [one.id === run.id, one.waiting])).toEqual([[true, true], [false, false]])
    await status(camille, 'POST', url, { accept: false })
    await vi.waitFor(async () => expect(await db.$count(schema.run, eq(schema.run.status, 'running'))).toBe(0))
  })

  test('sans réponse après 15 minutes, la demande vaut refus', async () => {
    await launch(create('Trop tard'))
    const { url } = await waiting()
    await db.update(schema.runAction).set({ createdAt: sql`now() - interval '15 minutes 1 second'` })
    expect(await status(camille, 'POST', url, { accept: true })).toEqual([409, 'already_answered'])
    const run = await finished()
    expect(run).toMatchObject({ status: 'done', answer: expect.stringContaining('vaut refus') })
    expect(run.actions[0]).toMatchObject({ status: 'expired', content: { texte: 'Trop tard' } })
    expect(ai.apps.changes).toEqual([])
  })

  test.each([
    ['l’outil est désactivé', () => status(camille, 'DELETE', '/tools/notion')],
    ['le compte est retiré', () => status(louis, 'DELETE', '/tool-accounts/notion')],
    ['le droit de lancer est retiré', () => restrict(louis, ['READ'])],
    [
      'la personne change d’organisation',
      async () => {
        const { organizationId } = await createAccount('ailleurs')
        await db.update(schema.user).set({ organizationId }).where(eq(schema.user.id, louis.id))
      },
    ],
  ])('la demande est annulée si %s', async (_why, change) => {
    await link(louis, 'notion', 'louis')
    await launch([create('Annulée'), search('ensuite')].join('\n'), ['notion'], louis)
    await waiting()
    await change()
    const run = await finished()
    expect(run.status).toBe('done')
    expect(run.actions.map((action: Action) => action.status)).toEqual(['cancelled', 'cancelled'])
    expect(ai.apps.calls).toEqual([])
  })

  test('une modification sans réponse claire n’est pas refaite, et reste à vérifier', async () => {
    await launch(create('PERDUE'))
    await status(camille, 'POST', (await waiting()).url, { accept: true })
    const run = await finished()
    expect(run.answer).toContain('Ne la refais pas')
    expect(statuses(run)).toEqual([['notion-create-pages', 'uncertain']])
    expect(ai.apps.changes).toHaveLength(1)
  })

  test('garde le contenu exact, et refuse des arguments mal écrits ou trop longs', async () => {
    const texte = 'Ligne 1\nLigne 2 \u0000 « é » <b>'
    await launch([`OUTIL notion notion-create-pages {"z":1,"texte":${JSON.stringify(texte)},"a":[2]}`].join('\n'))
    const { action, url } = await waiting()
    expect(JSON.stringify(action.content)).toBe(JSON.stringify({ z: 1, texte, a: [2] }))
    await status(camille, 'POST', url, { accept: true })
    await finished()
    expect(ai.apps.changes[0]!.args).toEqual({ z: 1, texte, a: [2] })
    await launch(['OUTIL notion notion-create-pages {mal', 'OUTIL notion notion-create-pages [1]'].join('\n'))
    const run = await finished()
    expect(run.answer.match(/doit être un objet JSON/g)).toHaveLength(2)
    expect(run.actions).toEqual([])
  })

  test('un arrêt du serveur n’exécute aucune modification en attente', async () => {
    await launch(create('Jamais'))
    await waiting()
    await app.close()
    app = await start()
    const run = await last()
    expect(run).toMatchObject({ status: 'failed', failure: 'interrupted' })
    expect(run.actions[0].status).toBe('cancelled')
    expect(ai.apps.changes).toEqual([])
    // Coupure brutale : l'état restait en base.
    const [row] = await db.select().from(schema.runAction)
    const { id: _id, ...copy } = row!
    await db.delete(schema.runAction)
    await db.insert(schema.runAction).values([
      { ...copy, status: 'waiting', finishedAt: null },
      { ...copy, status: 'running', finishedAt: null },
      { ...copy, status: 'running', finishedAt: null, changes: false, content: null },
    ])
    await app.close()
    app = await start()
    await app.ready()
    expect((await last()).actions.map((action: Action) => action.status)).toEqual(['cancelled', 'uncertain', 'failed'])
  })

  test('supprimer l’assistant arrête un travail qui attend', async () => {
    await launch(create('Supprimée'))
    await waiting()
    expect(await status(camille, 'DELETE', `/assistants/${id}`)).toEqual([200, 'ok'])
    await vi.waitFor(async () => expect(await db.$count(schema.runAction)).toBe(0))
    expect(ai.apps.changes).toEqual([])
  })
})

test('un outil réservé ou une IA sans outils est refusé au lancement, et l’assistant peut partir sans', async () => {
  await link(camille, 'reserve')
  await give(['reserve', 'read'], ['notion', 'read'])
  await connect('gemini')
  expect(await launch('Un devis', ['reserve'])).toMatchObject({ code: 409, status: 'tool_incompatible', tool: 'reserve' })
  expect(await launch(search('ok'), ['notion'])).toMatchObject({ code: 202 })
  await finished()
  await connect('fictive', 'fictive-sans-outils')
  expect(await launch('Un devis', ['notion'])).toMatchObject({ code: 409, status: 'tool_incompatible', tool: 'notion' })
  expect(await launch('Un devis', [])).toMatchObject({ code: 202 })
  expect(await finished()).toMatchObject({ status: 'done' })
})
