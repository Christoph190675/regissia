import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { createToolClient, MAX_ANSWER, type ToolFailure } from '../src/tool-client.ts'
import { loadTools, TOOLS } from '../src/tools/index.ts'
import { startFakeAi } from './fake-ai.ts'

const catalog = await loadTools(TOOLS)
let ai: Awaited<ReturnType<typeof startFakeAi>>
let client: ReturnType<typeof createToolClient>
const token = 'acces-de-test'

beforeAll(async () => {
  ai = await startFakeAi()
  client = createToolClient(ai.url)
})
beforeEach(() => ai.apps.reset())
afterAll(() => ai.close())

test('le catalogue propose Notion et quatre outils de Google', () => {
  expect([...catalog.values()].map(({ name }) => name)).toEqual(['Gmail', 'Google Agenda', 'Google Drive', 'Google Sheets', 'Notion'])
})

test('un outil incomplet ou en double empêche le démarrage, et dit lequel', async () => {
  await expect(loadTools(new URL('./tools-invalid/', import.meta.url))).rejects.toThrow('Outil « sans-nom » : « name » absent.')
  await expect(loadTools(TOOLS, TOOLS)).rejects.toThrow(/en double/)
})

// Les mêmes contrôles pour chaque outil, y compris ceux qui viendront.
describe.each([...catalog.values()])('contrat de $name', (tool) => {
  const app = tool.company === 'Google' ? 'google' : 'notion'
  const failureOf = (action: Promise<unknown>) => action.then(() => 'ok', (error: { failure: ToolFailure }) => error.failure)
  const call = (texte: string, action = tool.reads.find((name) => /search|list|get/.test(name))!) => client.call(tool, token, action, { texte })
  beforeEach(() => ai.apps.access.set(token, { app, account: 'camille', client: '', scope: '', family: '' }))

  test('n’est joint que chez son éditeur, et ne sait ni envoyer un mail ni partager', () => {
    expect(new URL(tool.url).hostname).toMatch(app === 'google' ? /^\w+mcp\.googleapis\.com$/ : /^mcp\.notion\.com$/)
    if (app === 'google') expect(tool.url).toMatch(/\/mcp\/v1self$/)
    expect(tool.reads.filter((name) => /send|create|update|delete|^share|move|modify/.test(name))).toEqual([])
  })

  test('liste ses actions, et tient pour une modification tout ce qui n’est pas vérifié', async () => {
    const actions = await client.list(tool, token)
    expect(actions.length).toBeGreaterThan(1)
    for (const action of actions) {
      expect(action).toMatchObject({ name: expect.stringMatching(/^[\w-]+$/), title: expect.stringMatching(/./), schema: { type: 'object' } })
      expect(action.changes).toBe(!tool.reads.includes(action.name))
    }
    expect(actions.some(({ changes }) => changes)).toBe(true)
    // Dite sans effet par l'éditeur, mais jamais vérifiée.
    if (tool.id === 'notion') expect(actions.find(({ name }) => name === 'notion-nouveaute')?.changes).toBe(true)
  })

  test('rend le texte seul, et coupe une réponse trop longue', async () => {
    expect(await call('devis')).toContain('pour camille : devis')
    expect(await call('IMAGE')).toBe('Voici.\n\n[Image non transmise]\n\n[Lien non suivi : plan.pdf]')
    const long = await call('ENORME')
    expect(long.length).toBeLessThan(MAX_ANSWER + 200)
    expect(long).toContain('coupée par Regissia')
  })

  test('distingue un refus, une panne et une réponse perdue', async () => {
    expect(await failureOf(call('QUESTION'))).toBe('refused')
    expect(await failureOf(call('PERDUE'))).toBe('unanswered')
    expect(await failureOf(call('PANNE'))).toBe('unanswered')
    expect(await failureOf(client.call(tool, 'autre', tool.reads[0]!, {}))).toBe('unauthorized')
    ai.apps.down.add(new URL(tool.url).hostname)
    expect(await failureOf(call('devis'))).toBe('unavailable')
    expect(await failureOf(client.list(tool, token))).toBe('unavailable')
  })
})
