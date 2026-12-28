import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import type { Failure } from '../src/providers/provider.ts'
import { describeSource, openInstalled } from '../src/sandbox/installed.ts'
import { isPublic, publicLookup } from '../src/sandbox/outbound.ts'
import { runInSandbox, type Limits } from '../src/sandbox/sandbox.ts'
import { startFakeAi } from './fake-ai.ts'

const key = 'sk-fleurs-secret-1234'
const hosts = ['api.exemple.test']
const skill = { name: 'devis', files: [{ path: 'SKILL.md', content: '---\nname: devis\n---\n' }] }
let ai: Awaited<ReturnType<typeof startFakeAi>>

beforeAll(async () => {
  ai = await startFakeAi()
})
beforeEach(() => void (ai.state.seen.length = 0))
afterAll(() => ai.close())

/** Exécute ce code comme l'action listModels d'un composant, et rend sa réponse. */
const evaluate = (body: string, limits?: Partial<Limits>, timeout = 20_000, before = '') =>
  runInSandbox(
    { owner: 'fleurs', source: `${before}\nexport default { async listModels() { ${body} } }`, hosts, key, testUrl: ai.url, ...(limits && { limits }) },
    { name: 'listModels', timeout },
  )
const failure = (action: Promise<unknown>) =>
  action.then(
    (value) => ({ value }),
    (error: { failure: Failure; detail: { code?: string } }) => [error.failure, error.detail.code],
  )
/** Message de l'erreur que reçoit le composant après un appel. */
const refusal = (request: object) =>
  evaluate(`try { await http(${JSON.stringify(request)}); return 'accepté' } catch (error) { return error.message }`)

describe('ce qu’un composant ne peut pas atteindre', () => {
  test('ni l’application, ni ses réglages, ni les fichiers', async () => {
    const names = ['process', 'require', 'module', 'Buffer', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'setTimeout', 'console', '__call', '__start', 'std', 'os']
    expect(await evaluate(`return ${JSON.stringify(names)}.filter((name) => name in globalThis)`)).toEqual([])
    // Le détour habituel pour sortir d'une fausse isolation.
    expect(await evaluate(`return http.constructor.constructor('return typeof process')()`)).toBe('undefined')
    expect(await evaluate(`return wait.constructor.constructor('return typeof require')()`)).toBe('undefined')
    for (const name of ['node:fs', 'fs', '../config.ts']) {
      expect(await failure(evaluate('return 1', {}, 20_000, `import x from '${name}'`))).toEqual(['component_error', 'not_loadable'])
      expect(await failure(evaluate(`return await import('${name}')`))).toEqual(['component_error', 'error'])
    }
  })

  test('aucune trace d’une action à l’autre', async () => {
    const count = `globalThis.count = (globalThis.count ?? 0) + 1; return count`
    expect(await evaluate(count)).toBe(1)
    expect(await evaluate(count)).toBe(1)
  })

  test.each([
    ['une adresse non déclarée', 'https://autre.test/', 'undeclared_host'],
    ['un sous-domaine', 'https://x.api.exemple.test/', 'undeclared_host'],
    ['un nom trompeur', 'https://api.exemple.test@autre.test/', 'invalid_url'],
    ['le PC lui-même', 'https://localhost/', 'undeclared_host'],
    ['une adresse IP', 'https://127.0.0.1/', 'undeclared_host'],
    ['une connexion non chiffrée', 'http://api.exemple.test/', 'invalid_url'],
    ['un autre port', 'https://api.exemple.test:5432/', 'invalid_url'],
    ['un fichier', 'file:///etc/passwd', 'invalid_url'],
  ])('%s', async (_name, url, message) => {
    expect(await refusal({ url })).toBe(message)
    expect(ai.state.seen).toEqual([])
  })

  test('une adresse non déclarée, même par une redirection', async () => {
    const via = (target: string) => refusal({ url: `https://api.exemple.test/v1/redirection?vers=${encodeURIComponent(target)}`, headers: { authorization: 'Bearer {{cle}}' } })
    expect(await via('https://autre.test/')).toBe('undeclared_host')
    expect(await via('http://api.exemple.test/')).toBe('invalid_url')
    expect(await via('/v1/modeles')).toBe('accepté')
  })

  test('le réseau interne, même derrière un nom de domaine déclaré', async () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', '::ffff:127.0.0.1', '64:ff9b::7f00:1', 'fe80::1', 'fd00::1', 'ff02::1', '2002:7f00:1::', '2001:db8::1']) {
      expect([address, isPublic(address)]).toEqual([address, false])
    }
    for (const address of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1', '2001:4860:4860::8888']) {
      expect([address, isPublic(address)]).toEqual([address, true])
    }
    const resolved = await new Promise((done) => publicLookup('localhost', { all: true }, (error) => done(error?.message)))
    expect(resolved).toBe('private_address')
  })
})

describe('la clé', () => {
  test('accompagne l’appel, sans être donnée au composant', async () => {
    const source = `return [typeof cle, JSON.stringify(Object.getOwnPropertyNames(globalThis))]`
    expect(JSON.stringify(await evaluate(source))).not.toContain('secret')
    await evaluate(`await http({ url: 'https://api.exemple.test/v1/modeles', headers: { Authorization: 'Bearer {{cle}}' } })`)
    expect(ai.state.seen[0]!.headers.authorization).toBe(`Bearer ${key}`)
  })

  test('n’est remplacée ni dans l’adresse ni dans le contenu', async () => {
    const request = { method: 'POST', url: 'https://api.exemple.test/v1/modeles?c={{cle}}', headers: { authorization: 'Bearer {{cle}}' }, json: { cle: '{{cle}}' } }
    await refusal(request)
    expect(ai.state.seen[0]!.body).toBe('{"cle":"{{cle}}"}')
    expect(JSON.stringify({ ...ai.state.seen[0], headers: null })).not.toContain('secret')
  })

  test('n’est pas rendue par un serveur qui la répète', async () => {
    const url = 'https://api.exemple.test/v1/echo'
    const headers = { authorization: 'Bearer {{cle}}' }
    expect(await refusal({ url, headers })).toBe('key_in_response')
    expect(await refusal({ url, headers, saveAs: 'cle.txt' })).toBe('key_in_response')
  })
})

describe('les limites', () => {
  const alive = () => evaluate('return 1')
  test('un calcul sans fin est arrêté', async () => {
    expect(await failure(evaluate('while (true) {}', { compute: 200 }))).toEqual(['component_error', 'limit'])
    expect(await failure(evaluate('return 1', { compute: 200 }, 20_000, 'while (true) {}'))).toEqual(['component_error', 'limit'])
    // Une erreur interceptée ne donne pas un nouveau délai.
    const stubborn = 'while (true) { try { while (true) {} } catch {} }'
    expect(await failure(evaluate(stubborn, { compute: 200 }))).toEqual(['component_error', 'limit'])
    // Ni une erreur dont la lecture ne finit jamais.
    expect(await failure(evaluate(`throw { get failure() { while (true) {} } }`, { compute: 200 }))).toEqual(['component_error', 'error'])
    expect(await alive()).toBe(1)
  })

  test('une expression régulière sans fin est arrêtée, et l’application répond pendant ce temps', async () => {
    let ticks = 0
    const timer = setInterval(() => ticks++, 20)
    const slow = failure(evaluate(`return /^(a+)+$/.test('a'.repeat(60) + 'b')`, { compute: 300 }))
    expect((await slow as string[])[0]).toBe('component_error')
    clearInterval(timer)
    expect(ticks).toBeGreaterThan(5)
  })

  test('trop de mémoire', async () => {
    const greedy = 'const all = []; while (true) all.push(new Array(100000).fill(1))'
    expect(await failure(evaluate(greedy))).toEqual(['component_error', 'limit'])
    expect(await failure(evaluate(`return 'x'.repeat(2 ** 29)`))).toEqual(['component_error', 'limit'])
    expect(await failure(evaluate('const f = () => f(); return f()'))).toEqual(['component_error', 'limit'])
  })

  test('trop d’appels, trop d’attente, ou rien à attendre', async () => {
    expect(await failure(evaluate('while (true) await wait(0)', { calls: 20 }))).toEqual(['component_error', 'too_many_calls'])
    expect(await failure(evaluate('await wait(50000)', {}, 300))).toEqual(['component_error', 'timeout'])
    expect(await failure(evaluate('await new Promise(() => {})'))).toEqual(['component_error', 'error'])
  })

  test('trop d’actions à la fois, sans gêner une autre organisation', async () => {
    const slow = evaluate('await wait(400)', { actions: 1 })
    expect(await failure(evaluate('return 1', { actions: 1 }))).toEqual(['component_error', 'too_many_actions'])
    const other = { owner: 'atelier', source: 'export default { listModels: () => 2 }', hosts, key, limits: { actions: 1 } }
    expect(await runInSandbox(other, { name: 'listModels', timeout: 20_000 })).toBe(2)
    await slow
    expect(await evaluate('return 1', { actions: 1 })).toBe(1)
  })
})

describe('ce qu’un composant répond', () => {
  const open = (source: string, keepsAssistants = false) =>
    openInstalled({ owner: 'fleurs', source, hosts, keepsAssistants }, { key, testUrl: ai.url, onCleanupError: () => {} })
  const run = (body: string, files: { name: string; content: Buffer }[] = []) =>
    open(`export default { async run({ files }) { ${body} } }`).run({ model: 'm', skill, request: 'Un devis', files, signal: new AbortController().signal })

  test('une raison connue est gardée, le reste devient une erreur du composant', async () => {
    expect(await failure(run(`fail('no_credit')`))).toEqual(['no_credit', 'component'])
    expect(await failure(run(`fail('sk-secret')`))).toEqual(['component_error', 'error'])
    expect(await failure(run(`fail('interrupted')`))).toEqual(['component_error', 'error'])
    const wrongKey = `await http({ url: 'https://api.exemple.test/v1/modeles', headers: { authorization: 'Bearer x' } })`
    expect(await failure(run(wrongKey))).toEqual(['invalid_key', 'component'])
    ai.state.down = true
    expect(await failure(run(wrongKey))).toEqual(['provider_error', 'component'])
    ai.state.down = false
  })

  test('une réponse mal formée est refusée', async () => {
    for (const answer of ['1', '{}', '{ answer: 1 }', `{ answer: '', files: 1 }`]) {
      expect(await failure(run(`return ${answer}`))).toEqual(['component_error', 'invalid_answer'])
    }
    expect(await failure(run(`return { answer: '', files: [{ ref: 'autre' }] }`))).toEqual(['component_error', 'unknown_file'])
    for (const models of ['1', '[1]', `[{ id: '' }]`, `Array(501).fill({ id: 'a' })`]) {
      expect(await failure(open(`export default { listModels: () => ${models} }`).listModels())).toEqual(['component_error', 'invalid_answer'])
    }
    expect(await open(`export default { listModels: () => [{ id: 'a', label: 'x\\ny' }] }`).listModels()).toEqual([{ id: 'a', label: 'a' }])
  })

  test('un fichier joint passe sans être lu, et un travail s’interrompt', async () => {
    const files = [{ name: 'prix.txt', content: Buffer.from('3 €') }]
    expect(await run(`return { answer: JSON.stringify(files), files }`, files)).toEqual({
      answer: '[{"name":"prix.txt","size":5,"ref":"joint-1"}]',
      files,
      filesSkipped: 0,
    })
    const provider = open('export default { run: () => wait(60000) }')
    const signal = AbortSignal.timeout(200)
    expect((await failure(provider.run({ model: 'm', skill, request: '', files: [], signal })) as string[])[0]).toBe('interrupted')
  })

  test('l’envoi rend ses identifiants', async () => {
    const source = `export default {
      upload: ({ skill, remoteId }) => ({ remoteId: remoteId ?? skill.name, remoteVersion: '1' }),
      exists: ({ remoteId }) => remoteId === 'devis' }`
    const { storage } = open(source, true)
    expect(await storage!.upload(skill)).toEqual({ remoteId: 'devis', remoteVersion: '1' })
    expect(await storage!.upload(skill, 'ancien')).toEqual({ remoteId: 'ancien', remoteVersion: '1' })
    expect([await storage!.exists('devis'), await storage!.exists('autre')]).toEqual([true, false])
    expect(open(source).storage).toBeUndefined()
  })
})

describe('lire la présentation d’un fichier', async () => {
  const template = await readFile(new URL('../src/modele-composant.js', import.meta.url), 'utf8')
  const read = (source: string) => describeSource('fleurs', source)

  test('le modèle est valide', async () => {
    expect(await read(template)).toEqual({
      description: {
        slug: 'exemple',
        app: 'Exemple',
        company: 'Exemple SA',
        icon: expect.stringMatching(/^<svg /),
        keyUrl: 'https://exemple.test/cles',
        hosts: ['api.exemple.test'],
        notice: 'Exemple ne lit que les fichiers texte.',
        keepsAssistants: false,
      },
    })
  })

  test('l’icône est facultative', async () => {
    expect(await read(template.replace(/ {2}icon: .*\n/, ''))).toEqual({ description: expect.not.objectContaining({ icon: expect.anything() }) })
  })

  test('un fichier illisible', async () => {
    for (const source of ['bonjour tout le monde', 'export default', '<html>', 'throw 1', 'await new Promise(() => {})', `export default {}\0`]) {
      expect(await read(source)).toEqual({ problem: 'not_loadable' })
    }
    expect(await read('export const a = 1')).toEqual({ problem: 'missing_field', field: 'id' })
  })

  test.each([
    [`id: 'exemple'`, `id: 'Exemple !'`, 'invalid_field', 'id'],
    [`app: 'Exemple'`, `app: 'Exe\\u202emple'`, 'invalid_field', 'app'],
    [`company: 'Exemple SA',`, '', 'missing_field', 'company'],
    [`icon: '<svg`, `icon: '<img`, 'invalid_field', 'icon'],
    [`r="11"`, `r="${'1'.repeat(10_000)}"`, 'invalid_field', 'icon'],
    [`keyUrl: 'https:`, `keyUrl: 'javascript:`, 'invalid_field', 'keyUrl'],
    [`['api.exemple.test']`, `[]`, 'invalid_field', 'hosts'],
    [`['api.exemple.test']`, `['127.0.0.1']`, 'invalid_field', 'hosts'],
    [`['api.exemple.test']`, `['*.exemple.test']`, 'invalid_field', 'hosts'],
    [`['api.exemple.test']`, `['a.fr', 'b.fr', 'c.fr', 'd.fr', 'e.fr', 'f.fr']`, 'invalid_field', 'hosts'],
    [`async listModels()`, `async autre()`, 'missing_field', 'listModels'],
    [`async run(`, `async upload(`, 'missing_field', 'run'],
    [`async listModels()`, `async upload() {}, async listModels()`, 'missing_field', 'exists'],
  ])('%s remplacé par %s', async (from, to, problem, field) => {
    expect(await read(template.replace(from, to))).toEqual({ problem, field })
  })
})
