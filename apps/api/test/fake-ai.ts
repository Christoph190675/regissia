import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createFakeApps } from './fake-apps.ts'

/**
 * Fausse IA : répond comme les API de Claude, d'OpenAI et de Google, sans rien facturer. Les vraies
 * bibliothèques l'appellent, donc les demandes envoyées sont aussi celles de l'application.
 *
 * Une clé acceptée s'écrit « sk-compte-suite ». Le texte de la demande choisit ce qui arrive :
 * REFUS, LONG, PAUSE, ATTENDRE, CREDIT, MODELE, INCOMPATIBLE, GROS, NUL ou une réponse normale.
 *
 * Quand Regissia lui donne des outils, chaque ligne « OUTIL gmail search_threads {"texte":"devis"} » de la
 * demande est une action à faire, après lecture du mode d'emploi de la première. ENSEMBLE les demande
 * toutes à la fois, et BOUCLE les redemande sans fin. La réponse reprend ce que les outils ont rendu.
 *
 * Elle joue aussi l'IA d'exemple de src/modele-composant.js, sous le nom api.exemple.test.
 */
type Skill = { account: string; name: string; versions: string[] }
type StoredFile = { name: string; content: Buffer; size?: number }
type Run = { skill: Skill; prompt: string; files: StoredFile[]; results?: string[] }
type Call = { name: string; input: Record<string, unknown> }

const MODELS = {
  anthropic: [
    { id: 'claude-essai', display_name: 'Claude Essai', max_tokens: 32_000, capabilities: null },
    {
      id: 'claude-sans-outil',
      display_name: 'Claude sans outil',
      max_tokens: 8_000,
      capabilities: { server_tools: { code_execution: { supported: false } } },
    },
  ],
  openai: ['gpt-essai', 'gpt-autre', 'text-embedding-essai', 'gpt-image-essai', 'whisper-essai'],
  gemini: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-image-essai'],
  exemple: ['exemple-1', 'exemple-2'],
}

/** Actions suivantes d'un travail, d'après les réponses déjà reçues. Rien quand il est temps de conclure. */
function nextCalls(prompt: string, received: number, functions: string[]): Call[] {
  if (functions.length === 0) return []
  if (!functions.includes('mode_emploi') || !functions.includes('utiliser_outil')) throw new Error('fonctions absentes')
  const asked = [...prompt.matchAll(/^OUTIL (\S+) (\S+) (.*)$/gm)].map(([, outil, action, args]) => ({ outil, action, arguments: args }))
  const [first] = asked
  if (!first) return []
  if (received === 0) return [{ name: 'mode_emploi', input: { outil: first.outil, action: first.action } }]
  const uses = asked.map((input) => ({ name: 'utiliser_outil', input }))
  if (prompt.includes('BOUCLE')) return uses.slice(0, 1)
  return prompt.includes('ENSEMBLE') ? (received === 1 ? uses : []) : uses.slice(received - 1, received)
}

class Refusal extends Error {
  readonly status: number
  readonly body: object
  constructor(status: number, error: object) {
    super('refus')
    this.status = status
    this.body = { type: 'error', error }
  }
}
const missing = () => new Refusal(404, { type: 'not_found_error', message: 'introuvable' })

export async function startFakeAi(port = 0) {
  const skills = new Map<string, Skill>()
  const files = new Map<string, StoredFile>()
  const containers = new Map<string, { skill: Skill; files: StoredFile[]; outputs: string[] }>()
  const responses = new Map<string, { run: Run; containerId: string; polls: number; functions: string[] }>()
  /** Environnements de Google, et travaux de Google et de l'IA d'exemple. */
  const environments = new Map<string, { account: string; sources: { target: string; content: string }[]; files: Map<string, StoredFile> }>()
  const works = new Map<string, { prompt: string; environment?: string; skill: Skill; files: StoredFile[]; outputs: string[]; polls: number; results?: string[]; functions?: string[] }>()
  const state = {
    environments,
    works,
    /** Demandes reçues par l'IA d'exemple. */
    seen: [] as { path: string; headers: IncomingMessage['headers']; body: string }[],
    skills,
    files,
    containers,
    responses,
    cancelled: 0,
    /** Tout ce que les trois IA ont reçu. */
    received: [] as string[],
    /** Google refuse un travail en arrière-plan qui a des fonctions. */
    foregroundOnly: false,
    /** Panne générale : toutes les demandes échouent. */
    down: false,
    /** Modèles retirés par le fournisseur. */
    retired: new Set<string>(),
  }
  let counter = 0
  const newId = (prefix: string) => `${prefix}_${++counter}`

  function skillIn(account: string, id: string) {
    const skill = skills.get(id)
    if (skill?.account !== account) throw missing()
    return skill
  }

  /** Vérifie le skill comme le font les fournisseurs, puis l'enregistre. */
  async function saveSkill(account: string, request: IncomingMessage, body: Buffer, existing?: Skill) {
    const paths = [...body.toString('utf8').matchAll(/filename="([^"]*)"/g)].map(([, path]) => path!)
    const received = (await uploaded(request, body)).map((file) => file.content.toString('utf8'))
    const [content = ''] = received
    const header = /^---\nname: (.*)\ndescription: (".*")\n---\n/.exec(content)
    const name = header?.[1] ?? ''
    const description = JSON.parse(header?.[2] ?? '""') as string
    const valid =
      paths[0] === `${name}/SKILL.md` &&
      new Set(paths).size === received.length &&
      paths.every((path) => path.startsWith(`${name}/`)) &&
      linksOf(content).every((link) => paths.includes(`${name}/${link}`)) &&
      /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) &&
      name.length <= 64 &&
      !/claude|anthropic/.test(name) &&
      description.length > 0 &&
      description.length <= 1_024 &&
      !/[<>]/.test(description) &&
      (!existing || existing.name === name)
    if (!valid) throw new Refusal(400, { type: 'invalid_request_error', message: 'skill invalide' })
    if (existing) {
      existing.versions.push(received.join('\n'))
      return existing
    }
    const id = newId('skill')
    skills.set(id, { account, name, versions: [received.join('\n')] })
    return Object.assign(skills.get(id)!, { id })
  }

  function produce({ skill, files: joined, prompt }: Run): string[] {
    const add = (file: StoredFile) => {
      const id = newId('file')
      files.set(id, file)
      return id
    }
    const text = [skill.name, ...joined.map(({ name, content }) => `${name}: ${content.toString()}`)].join('\n')
    const produced = [add({ name: 'résultat (1).txt', content: Buffer.from(text) })]
    if (prompt.includes('GROS')) {
      produced.push(add({ name: 'gros.zip', content: Buffer.from('x'), size: 60 * 1_024 * 1_024 }))
    }
    return produced
  }
  const answerOf = ({ skill, prompt, results = [] }: Run) =>
    `Voici le résultat de ${skill.name}.${prompt.includes('NUL') ? '\0' : ''}${results.map((result) => `\n[${result}]`).join('')}`

  function failIfAsked(prompt: string, provider: 'anthropic' | 'openai' | 'gemini' | 'exemple') {
    if (prompt.includes('MODELE')) throw missing()
    if (prompt.includes('INCOMPATIBLE')) {
      throw new Refusal(400, { type: 'invalid_request_error', message: 'outil non accepté par ce modèle' })
    }
    if (!prompt.includes('CREDIT')) return
    if (provider === 'exemple') throw new Refusal(402, { message: 'crédit épuisé' })
    throw provider === 'anthropic'
      ? new Refusal(400, { type: 'invalid_request_error', message: 'Your credit balance is too low' })
      : new Refusal(429, { type: 'insufficient_quota', code: 'insufficient_quota', message: 'quota' })
  }

  async function anthropic(path: string, request: IncomingMessage, body: Buffer, reply: ServerResponse) {
    const account = accountOf(String(request.headers.authorization).replace('Bearer ', ''))
    const [, , kind, id, action] = path.split('/')
    if (kind === 'models') {
      const models = MODELS.anthropic.filter((model) => !state.retired.has(model.id))
      if (!id) return { data: models.map((model) => ({ type: 'model', ...model })), has_more: false }
      const model = models.find((candidate) => candidate.id === id)
      if (!model) throw missing()
      return model
    }
    if (kind === 'skills') {
      if (request.method === 'GET') return skillIn(account, id!) && { id }
      const existing = id ? skillIn(account, id) : undefined
      const saved = await saveSkill(account, request, body, existing)
      const version = `version_${saved.versions.length}`
      return existing ? { id: version } : { ...saved, latest_version_id: version }
    }
    if (kind === 'files') return serveFile(request, body, reply, id, action === 'content')
    if (kind !== 'messages') throw missing()

    const message = JSON.parse(body.toString('utf8')) as {
      container: { id?: string; skills: { skill_id: string; version: string }[] }
      tools: { name: string }[]
      messages: { role: string; content: { type: string; text?: string; file_id?: string; tool_use_id?: string; content?: string }[] }[]
    }
    const [reference] = message.container.skills
    const skill = skillIn(account, reference!.skill_id)
    if (!message.tools.some(({ name }) => name === 'code_execution')) throw missing()
    if (reference!.version !== `version_${skill.versions.length}`) throw missing()
    const asked = message.messages[0]!.content
    const prompt = asked[0]!.text!
    failIfAsked(prompt, 'anthropic')
    const joined = asked.flatMap(({ file_id }) => (file_id ? [files.get(file_id)!] : []))
    const results = message.messages.flatMap(({ content }) => content.flatMap((block) => (block.type === 'tool_result' ? [block.content!] : [])))
    const run = { skill, prompt, files: joined, results }

    const stream = (stopReason: string, content: object[]) => {
      reply.writeHead(200, { 'content-type': 'text/event-stream' })
      const send = (type: string, data: object) =>
        reply.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
      const usage = { input_tokens: 1, output_tokens: 1 }
      const container = { id: 'conteneur', expires_at: '2030-01-01T00:00:00Z' }
      const base = { id: 'msg', type: 'message', role: 'assistant', model: 'claude-essai', content: [], usage }
      send('message_start', { message: { ...base, container, stop_reason: null, stop_sequence: null } })
      content.forEach((block, index) => {
        const { type, input } = block as { type: string; input?: object }
        const called = type === 'tool_use'
        send('content_block_start', { index, content_block: called ? { ...block, input: {} } : block })
        if (called) send('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } })
        send('content_block_stop', { index })
      })
      send('message_delta', { delta: { stop_reason: stopReason, stop_sequence: null, container }, usage })
      send('message_stop', {})
      reply.end()
    }
    const text = (value: string) => ({ type: 'text', text: value, citations: null })
    if (prompt.includes('ATTENDRE')) {
      // Ne répond pas : l'application doit couper elle-même.
      await once(request.socket, 'close')
      state.cancelled++
      return undefined
    }
    if (prompt.includes('REFUS')) return stream('refusal', [])
    if (prompt.includes('LONG')) return stream('max_tokens', [text('Voici le dé')])
    if (prompt.includes('PAUSE') && message.messages.length === 1) return stream('pause_turn', [text('Je cherche.')])
    if (message.messages.length > 1 && message.container.id !== 'conteneur') throw missing()
    const functions = message.tools.map(({ name }) => name).filter((name) => /^(mode_emploi|utiliser_outil)$/.test(name))
    const calls = nextCalls(prompt, results.length, functions)
    if (calls.length > 0) {
      return stream('tool_use', [
        text('Je regarde.'),
        ...calls.map((call, index) => ({ type: 'tool_use', id: `appel_${results.length + index}`, caller: { type: 'direct' }, ...call })),
      ])
    }
    return stream('end_turn', [
      text('Je commence.'),
      { type: 'server_tool_use', id: 'outil', name: 'bash_code_execution', input: {}, caller: { type: 'direct' } },
      {
        type: 'bash_code_execution_tool_result',
        tool_use_id: 'outil',
        content: {
          type: 'bash_code_execution_result',
          stdout: '',
          stderr: '',
          return_code: 0,
          content: produce(run).map((file_id) => ({ type: 'bash_code_execution_output', file_id })),
        },
      },
      text(answerOf(run)),
    ])
  }

  async function openai(path: string, request: IncomingMessage, body: Buffer, reply: ServerResponse) {
    const account = accountOf(String(request.headers.authorization).replace('Bearer ', ''))
    const [, , kind, id, action, fileId, content] = path.split('/')
    if (kind === 'models') {
      const kept = MODELS.openai.filter((model) => !state.retired.has(model))
      return { object: 'list', data: kept.map((model) => ({ id: model, object: 'model' })) }
    }
    if (kind === 'skills') {
      if (request.method === 'GET') return skillIn(account, id!) && { id }
      const existing = id ? skillIn(account, id) : undefined
      const saved = await saveSkill(account, request, body, existing)
      const version = String(saved.versions.length)
      return existing ? { id: 'v', version } : { ...saved, latest_version: version }
    }
    if (kind === 'files') return serveFile(request, body, reply, id, false)
    if (kind === 'containers') {
      if (!id) {
        const asked = JSON.parse(body.toString('utf8')) as {
          file_ids: string[]
          skills: { skill_id: string; version: string }[]
        }
        const skill = skillIn(account, asked.skills[0]!.skill_id)
        if (asked.skills[0]!.version !== String(skill.versions.length)) throw missing()
        const container = newId('container')
        containers.set(container, { skill, files: asked.file_ids.map((file) => files.get(file)!), outputs: [] })
        return { id: container, status: 'running' }
      }
      const container = containers.get(id)
      if (!container) throw missing()
      if (request.method === 'DELETE') return containers.delete(id) && {}
      if (content) return sendContent(reply, files.get(fileId!)!)
      const inputs = container.files.map(({ name }) => ({ id: 'joint', path: `/mnt/data/${name}`, bytes: 1, source: 'user' }))
      const outputs = container.outputs.map((file) => {
        const { name, size, content: data } = files.get(file)!
        return { id: file, path: `/mnt/data/${name}`, bytes: size ?? data.length, source: 'assistant' }
      })
      return { object: 'list', data: [...inputs, ...outputs], has_more: false }
    }
    if (kind !== 'responses') throw missing()

    if (!id) {
      const asked = JSON.parse(body.toString('utf8')) as {
        input: string | { type: string; output: string }[]
        previous_response_id?: string
        background: boolean
        tools: { type: string; name?: string; environment?: { container_id: string } }[]
      }
      const containerId = asked.tools.find(({ type }) => type === 'shell')!.environment!.container_id
      const container = containers.get(containerId)
      if (!container || !asked.background) throw missing()
      const response = newId('resp')
      const functions = asked.tools.flatMap(({ type, name }) => (type === 'function' ? [name!] : []))
      if (typeof asked.input === 'string') {
        failIfAsked(asked.input, 'openai')
        const run = { skill: container.skill, prompt: asked.input, files: container.files, results: [] }
        responses.set(response, { run, containerId, polls: 0, functions })
      } else {
        const previous = responses.get(asked.previous_response_id!)
        if (previous?.containerId !== containerId) throw missing()
        const results = [...previous.run.results!, ...asked.input.map(({ output }) => output)]
        responses.set(response, { run: { ...previous.run, results }, containerId, polls: 0, functions })
      }
      return { id: response, object: 'response', status: 'queued', output: [] }
    }
    const found = responses.get(id)
    if (!found) throw missing()
    if (action === 'cancel') return ++state.cancelled && { id, status: 'cancelled', output: [] }
    if (request.method === 'DELETE') return responses.delete(id) && {}
    const { run, containerId, functions } = found
    const message = (part: object) => ({ type: 'message', id: 'msg', role: 'assistant', status: 'completed', content: [part] })
    const done = (status: string, extra: object) => ({ id, object: 'response', status, output: [], ...extra })
    if (run.prompt.includes('ATTENDRE') || found.polls++ === 0) return done('in_progress', {})
    if (run.prompt.includes('REFUS')) return done('completed', { output: [message({ type: 'refusal', refusal: 'Non' })] })
    if (run.prompt.includes('LONG')) return done('incomplete', { incomplete_details: { reason: 'max_output_tokens' } })
    const calls = nextCalls(run.prompt, run.results!.length, functions)
    if (calls.length > 0) {
      const output = calls.map(({ name, input }, index) => ({
        type: 'function_call',
        id: `fc_${index}`,
        call_id: `appel_${index}`,
        name,
        arguments: JSON.stringify(input),
        status: 'completed',
      }))
      return done('completed', { output })
    }
    containers.get(containerId)!.outputs.push(...produce(run))
    return done('completed', { output: [message({ type: 'output_text', text: answerOf(run), annotations: [] })] })
  }

  async function gemini(path: string, request: IncomingMessage, body: Buffer, reply: ServerResponse) {
    const account = accountOf(String(request.headers['x-goog-api-key']), 400)
    const upload = path.startsWith('/upload/')
    const [, , kind, id, action, ...rest] = path.replace('/upload', '').split('/').map(decodeURIComponent)
    const json = () => JSON.parse(body.toString('utf8'))
    if (kind === 'models') {
      const kept = MODELS.gemini.filter((model) => !state.retired.has(model))
      return { models: kept.map((model) => ({ name: `models/${model}`, displayName: `Essai ${model}` })) }
    }
    if (kind === 'environments') {
      if (!id) {
        const created = newId('env')
        environments.set(created, { account, sources: json().sources, files: new Map() })
        return { id: created }
      }
      const environment = environments.get(id)
      if (environment?.account !== account) throw missing()
      if (request.method === 'DELETE') return environments.delete(id) && {}
      const file = rest.join('/')
      if (upload && request.method === 'PUT') {
        environment.files.set(file, { name: rest.at(-1)!, content: Buffer.alloc(0) })
        reply.setHeader('x-goog-upload-url', `http://${request.headers.host}/gemini/v1beta/depot/${id}/${encodeURIComponent(file)}`)
        return {}
      }
      if (action !== 'files') throw missing()
      const found = environment.files.get(file)
      if (found) return sendContent(reply, found)
      const files = [...environment.files].filter(([name]) => name.startsWith(`${file}/`))
      if (files.length === 0) throw missing()
      const entry = (name: string, extra: object) => ({ name: name.split('/').at(-1), path: name, ...extra })
      return {
        files: [
          entry(`${file}/dossier`, { type: 'DIRECTORY' }),
          ...files.map(([name, { content, size }]) => entry(name, { type: 'FILE', size_bytes: String(size ?? content.length) })),
        ],
      }
    }
    if (kind === 'depot') {
      environments.get(id!)!.files.get(action!)!.content = body
      return { name: action }
    }
    if (kind !== 'interactions') throw missing()
    if (!id) {
      const asked = json() as { agent: string; agent_config: { model: string }; environment: string; input: string | { result: string }[]; background: boolean; previous_interaction_id?: string; tools?: { type: string; name?: string }[] }
      const environment = environments.get(asked.environment)
      if (!environment || !asked.agent.startsWith('antigravity-')) throw missing()
      const functions = (asked.tools ?? []).flatMap(({ type, name: own }) => (type === 'function' ? [own!] : []))
      if (asked.background === (functions.length > 0 && state.foregroundOnly)) {
        throw new Refusal(400, { code: 400, message: 'arrière-plan refusé' })
      }
      if (functions.length > 0 && !asked.tools!.some(({ type }) => type === 'code_execution')) throw missing()
      const polls = asked.background ? 0 : 1
      if (typeof asked.input !== 'string') {
        const previous = works.get(asked.previous_interaction_id!)
        if (previous?.environment !== asked.environment) throw missing()
        const next = newId('int')
        works.set(next, { ...previous, results: [...previous.results!, ...asked.input.map(({ result }) => result)], functions, polls })
        return asked.background ? { id: next, status: 'queued' } : progress(next)
      }
      failIfAsked(asked.input, 'gemini')
      const [source] = environment.sources
      const name = /^\/\.agents\/skills\/([^/]+)\/SKILL\.md$/.exec(source!.target)?.[1]
      if (!name || !source!.content.startsWith(`---\nname: ${name}\n`)) throw missing()
      const targets = environment.sources.map(({ target }) => target)
      if (!linksOf(source!.content).every((link) => targets.includes(`/.agents/skills/${name}/${link}`))) throw missing()
      const work = newId('int')
      const skill = { account, name, versions: [environment.sources.map(({ content }) => content).join('\n')] }
      works.set(work, { prompt: asked.input, environment: asked.environment, skill, files: [...environment.files.values()], outputs: [], polls, results: [], functions })
      return asked.background ? { id: work, status: 'queued' } : progress(work)
    }
    const work = works.get(id)
    if (!work) throw missing()
    if (action === 'cancel') return ++state.cancelled && { id, status: 'cancelled' }
    if (request.method === 'DELETE') return works.delete(id) && {}
    return progress(id)
  }

  /** État d'un travail de Google. */
  function progress(id: string) {
    const work = works.get(id)!
    if (work.prompt.includes('ATTENDRE') || work.polls++ === 0) return { id, status: 'in_progress' }
    if (work.prompt.includes('LONG')) return { id, status: 'incomplete' }
    const calls = nextCalls(work.prompt, work.results!.length, work.functions!)
    if (calls.length > 0) {
      const steps = calls.map(({ name, input }, index) => ({ type: 'function_call', id: `appel_${index}`, name, arguments: input }))
      return { id, status: 'requires_action', steps }
    }
    if (!work.prompt.includes('SANS FICHIER')) {
      for (const file of produce(work)) {
        const output = files.get(file)!
        environments.get(work.environment!)!.files.set(`workspace/resultats/${output.name}`, output)
        files.delete(file)
      }
    }
    return { id, status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: answerOf(work) }] }] }
  }

  async function exemple(path: string, request: IncomingMessage, body: Buffer, reply: ServerResponse) {
    state.seen.push({ path, headers: request.headers, body: body.toString('utf8') })
    const account = accountOf(String(request.headers.authorization).replace('Bearer ', ''))
    const [, , kind, id] = path.split('/')
    if (kind === 'modeles') return { modeles: MODELS.exemple.map((code) => ({ code, nom: `Modèle ${code}` })) }
    if (kind === 'echo') return { recu: request.headers.authorization }
    if (kind === 'redirection') {
      const target = new URL(request.url!, 'http://localhost').searchParams.get('vers')!
      return void reply.writeHead(302, { location: target }).end()
    }
    if (kind === 'fichiers') {
      const file = files.get(id ?? '')
      if (id && !file) throw missing()
      // Cette IA ne donne pas la taille à l'avance : un fichier trop gros se découvre en le lisant.
      if (file) return sendContent(reply, file.size ? { ...file, content: Buffer.alloc(file.size) } : file)
      const [sent] = await uploaded(request, body)
      const code = newId('file')
      files.set(code, sent!)
      return { code }
    }
    if (kind !== 'travaux') throw missing()
    if (!id) {
      const asked = JSON.parse(body.toString('utf8')) as { modele: string; consignes: string; demande: string; fichiers: string[] }
      failIfAsked(asked.demande, 'exemple')
      const name = /^---\nname: (.*)\n/.exec(asked.consignes)![1]!
      const code = newId('travail')
      const joined = asked.fichiers.map((file) => files.get(file)!)
      works.set(code, { prompt: asked.demande, skill: { account, name, versions: [] }, files: joined, outputs: [], polls: 0 })
      return { code, etat: 'en cours' }
    }
    const work = works.get(id)
    if (!work) throw missing()
    if (work.prompt.includes('ATTENDRE')) return { code: id, etat: 'en cours' }
    if (work.prompt.includes('REFUS')) return { etat: 'refus' }
    const produced = produce(work).map((code) => ({ code, nom: files.get(code)!.name }))
    return { etat: 'fini', reponse: answerOf(work), fichiers: produced }
  }

  async function serveFile(
    request: IncomingMessage,
    body: Buffer,
    reply: ServerResponse,
    id: string | undefined,
    content: boolean,
  ) {
    if (!id) {
      const [file] = await uploaded(request, body)
      const created = newId('file')
      files.set(created, file!)
      return { id: created }
    }
    const file = files.get(id)
    if (!file) throw missing()
    if (request.method === 'DELETE') return files.delete(id) && { id }
    if (content) return sendContent(reply, file)
    return { id, filename: file.name, size_bytes: file.size ?? file.content.length, downloadable: true }
  }

  const apps = createFakeApps(() => address)
  let address = ''
  const server = createServer(async (request, reply) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    const body = Buffer.concat(chunks)
    const path = request.url!.split('?')[0]!
    try {
      if (path === '/') return void reply.end('ok')
      if (await apps.handle(path, request, body, reply)) return
      if (state.down) throw new Refusal(500, { type: 'api_error', message: 'panne' })
      const [, name = ''] = path.split('/')
      if (!path.includes('exemple')) state.received.push(body.toString('utf8'))
      const services = { anthropic, openai, gemini, 'api.exemple.test': exemple }
      const service = Object.hasOwn(services, name) ? services[name as keyof typeof services] : undefined
      if (!service) throw missing()
      const answer = await service(path.slice(name.length + 1), request, body, reply)
      if (answer) reply.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(error)
      const refusal = error instanceof Refusal ? error : new Refusal(500, { message: 'erreur' })
      // Évite que les bibliothèques attendent avant de réessayer.
      const headers = { 'content-type': 'application/json', 'x-should-retry': 'false' }
      reply.writeHead(refusal.status, headers).end(JSON.stringify(refusal.body))
    }
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    ...state,
    state,
    apps: apps.state,
    url: address,
    close: async () => {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

/** `refusal` : code du refus d'une clé. Google répond 400, les autres 401. */
function accountOf(key: string, refusal = 401): string {
  const account = /^sk-(\w+)-/.exec(key)?.[1]
  // Un vrai fournisseur cite parfois la clé dans son message : le journal ne doit pas la reprendre.
  if (!account) {
    const message = refusal === 400 ? 'API key not valid.' : `clé refusée : ${key}`
    throw new Refusal(refusal, { type: 'authentication_error', message })
  }
  return account
}

/** Fichiers cités par SKILL.md : ils doivent tous avoir été transmis. */
const linksOf = (content: string) => [...content.matchAll(/^Fichier : \[.*\]\((.*)\)$/gm)].map(([, path]) => path!)

async function uploaded(request: IncomingMessage, body: Buffer): Promise<StoredFile[]> {
  const headers = { 'content-type': request.headers['content-type']! }
  const form = await new Response(new Uint8Array(body), { headers }).formData()
  const found = [...form.values()].filter((value) => typeof value !== 'string')
  return Promise.all(
    found.map(async (file) => ({ name: file.name, content: Buffer.from(await file.arrayBuffer()) })),
  )
}

function sendContent(reply: ServerResponse, { content }: StoredFile) {
  reply.writeHead(200, { 'content-type': 'application/octet-stream' }).end(content)
  return undefined
}

// Lancée seule pour les parcours complets (voir e2e/playwright.config.ts).
if (import.meta.main) {
  const { url } = await startFakeAi(Number(new URL(process.env.AI_TEST_URL!).port))
  console.log(`Fausse IA sur ${url}`)
}
