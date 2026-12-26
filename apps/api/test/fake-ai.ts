import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Fausse IA : répond comme les API de Claude et d'OpenAI, sans rien facturer. Les vraies
 * bibliothèques l'appellent, donc les demandes envoyées sont aussi celles de l'application.
 *
 * Une clé acceptée s'écrit « sk-compte-suite ». Le texte de la demande choisit ce qui arrive :
 * REFUS, LONG, PAUSE, ATTENDRE, CREDIT, MODELE, INCOMPATIBLE, GROS, NUL ou une réponse normale.
 */
type Skill = { account: string; name: string; versions: string[] }
type StoredFile = { name: string; content: Buffer; size?: number }
type Run = { skill: Skill; prompt: string; files: StoredFile[] }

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
  const responses = new Map<string, { run: Run; containerId: string; polls: number }>()
  const state = {
    skills,
    files,
    containers,
    responses,
    cancelled: 0,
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
    const path = /filename="([^"]*)"/.exec(body.toString('utf8'))?.[1]
    const [file] = await uploaded(request, body)
    const content = file!.content.toString('utf8')
    const header = /^---\nname: (.*)\ndescription: (".*")\n---\n/.exec(content)
    const name = header?.[1] ?? ''
    const description = JSON.parse(header?.[2] ?? '""') as string
    const valid =
      path === `${name}/SKILL.md` &&
      /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) &&
      name.length <= 64 &&
      !/claude|anthropic/.test(name) &&
      description.length > 0 &&
      description.length <= 1_024 &&
      !/[<>]/.test(description) &&
      (!existing || existing.name === name)
    if (!valid) throw new Refusal(400, { type: 'invalid_request_error', message: 'skill invalide' })
    if (existing) {
      existing.versions.push(content)
      return existing
    }
    const id = newId('skill')
    skills.set(id, { account, name, versions: [content] })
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
  const answerOf = ({ skill, prompt }: Run) =>
    `Voici le résultat de ${skill.name}.${prompt.includes('NUL') ? '\0' : ''}`

  function failIfAsked(prompt: string, provider: 'anthropic' | 'openai') {
    if (prompt.includes('MODELE')) throw missing()
    if (prompt.includes('INCOMPATIBLE')) {
      throw new Refusal(400, { type: 'invalid_request_error', message: 'outil non accepté par ce modèle' })
    }
    if (!prompt.includes('CREDIT')) return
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
      messages: { role: string; content: { type: string; text?: string; file_id?: string }[] }[]
    }
    const [reference] = message.container.skills
    const skill = skillIn(account, reference!.skill_id)
    if (!message.tools.some(({ name }) => name === 'code_execution')) throw missing()
    if (reference!.version !== `version_${skill.versions.length}`) throw missing()
    const asked = message.messages[0]!.content
    const prompt = asked[0]!.text!
    failIfAsked(prompt, 'anthropic')
    const joined = asked.flatMap(({ file_id }) => (file_id ? [files.get(file_id)!] : []))
    const run = { skill, prompt, files: joined }

    const stream = (stopReason: string, content: object[]) => {
      reply.writeHead(200, { 'content-type': 'text/event-stream' })
      const send = (type: string, data: object) =>
        reply.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
      const usage = { input_tokens: 1, output_tokens: 1 }
      const container = { id: 'conteneur', expires_at: '2030-01-01T00:00:00Z' }
      const base = { id: 'msg', type: 'message', role: 'assistant', model: 'claude-essai', content: [], usage }
      send('message_start', { message: { ...base, container, stop_reason: null, stop_sequence: null } })
      content.forEach((block, index) => {
        send('content_block_start', { index, content_block: block })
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
        input: string
        background: boolean
        tools: { type: string; environment?: { container_id: string } }[]
      }
      const containerId = asked.tools.find(({ type }) => type === 'shell')!.environment!.container_id
      const container = containers.get(containerId)
      if (!container || !asked.background) throw missing()
      failIfAsked(asked.input, 'openai')
      const response = newId('resp')
      const run = { skill: container.skill, prompt: asked.input, files: container.files }
      responses.set(response, { run, containerId, polls: 0 })
      return { id: response, object: 'response', status: 'queued', output: [] }
    }
    const found = responses.get(id)
    if (!found) throw missing()
    if (action === 'cancel') return ++state.cancelled && { id, status: 'cancelled', output: [] }
    if (request.method === 'DELETE') return responses.delete(id) && {}
    const { run, containerId } = found
    const message = (part: object) => ({ type: 'message', id: 'msg', role: 'assistant', status: 'completed', content: [part] })
    const done = (status: string, extra: object) => ({ id, object: 'response', status, output: [], ...extra })
    if (run.prompt.includes('ATTENDRE') || found.polls++ === 0) return done('in_progress', {})
    if (run.prompt.includes('REFUS')) return done('completed', { output: [message({ type: 'refusal', refusal: 'Non' })] })
    if (run.prompt.includes('LONG')) return done('incomplete', { incomplete_details: { reason: 'max_output_tokens' } })
    containers.get(containerId)!.outputs.push(...produce(run))
    return done('completed', { output: [message({ type: 'output_text', text: answerOf(run), annotations: [] })] })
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

  const server = createServer(async (request, reply) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    const body = Buffer.concat(chunks)
    const path = request.url!.split('?')[0]!
    try {
      if (path === '/') return void reply.end('ok')
      if (state.down) throw new Refusal(500, { type: 'api_error', message: 'panne' })
      const answer = path.startsWith('/anthropic/')
        ? await anthropic(path.slice('/anthropic'.length), request, body, reply)
        : await openai(path.slice('/openai'.length), request, body, reply)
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
  return {
    ...state,
    state,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: async () => {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

function accountOf(key: string): string {
  const account = /^sk-(\w+)-/.exec(key)?.[1]
  // Un vrai fournisseur cite parfois la clé dans son message : le journal ne doit pas la reprendre.
  if (!account) throw new Refusal(401, { type: 'authentication_error', message: `clé refusée : ${key}` })
  return account
}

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
