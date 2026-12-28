import { setTimeout as delay } from 'node:timers/promises'
import { Worker } from 'node:worker_threads'
import { MAX_OUTPUT_BYTES, ProviderError, type Failure, type InputFile } from '../providers/provider.ts'
import { encodeForm, OutboundError, sendOutbound, type OutboundRequest } from './outbound.ts'
import type { FromWorker, Task, ToWorker } from './worker.ts'

/** Limites d'une action d'un composant installé. */
export const LIMITS = {
  memory: 64 * 1_024 * 1_024,
  /** Calcul, hors attente d'une réponse. */
  compute: 10_000,
  calls: 1_000,
  /** Actions simultanées d'une organisation. */
  actions: 10,
  wait: 60_000,
}
export type Limits = typeof LIMITS

/** Raisons qu'un composant peut annoncer avec `fail`. */
const ANNOUNCED = new Set<Failure>([
  'invalid_key',
  'no_credit',
  'rate_limited',
  'model_unavailable',
  'skill_missing',
  'refused',
  'too_long',
  // Reprise d'un appel échoué, voir explain.
  'provider_error',
])
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

export type StoredFile = InputFile & { tooLarge?: boolean }
export type SandboxOptions = {
  owner: string
  source: string
  hosts: string[]
  key: string
  testUrl?: string | undefined
  limits?: Partial<Limits>
}
export type Action = {
  name: 'describe' | 'listModels' | 'run' | 'upload' | 'exists'
  input?: unknown
  /** Fichiers joints, que le composant désigne par ces références. */
  files?: Map<string, StoredFile>
  timeout: number
  signal?: AbortSignal
}

const running = new Map<string, number>()

/** Une action, dans un thread et une machine JavaScript neufs. Rend ce que le composant a répondu, non vérifié. */
export async function runInSandbox(options: SandboxOptions, action: Action): Promise<unknown> {
  const { owner } = options
  const count = running.get(owner) ?? 0
  if (count >= (options.limits?.actions ?? LIMITS.actions)) throw componentError('too_many_actions')
  running.set(owner, count + 1)
  try {
    return await execute(options, action)
  } finally {
    const left = running.get(owner)! - 1
    if (left > 0) running.set(owner, left)
    else running.delete(owner)
  }
}

/** `code` vient de Regissia, jamais du composant : il peut aller au journal. */
export const componentError = (code: string) => new ProviderError('component_error', { code })

async function execute(options: SandboxOptions, { name, input, files = new Map(), timeout, signal }: Action) {
  const limits = { ...LIMITS, ...options.limits }
  const stop = new AbortController()
  const busy = new SharedArrayBuffer(8)
  const task: Task = { source: options.source, action: name, input, memory: limits.memory, compute: limits.compute, busy }
  const worker = new Worker(new URL('./worker.ts', import.meta.url), {
    workerData: task,
    // Rien de l'application ne passe : ni réglage, ni argument de démarrage.
    env: {},
    argv: [],
    execArgv: [],
    stdout: true,
    stderr: true,
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32 },
  })
  const { promise, resolve, reject } = Promise.withResolvers<unknown>()
  const interrupt = () => reject(new ProviderError('interrupted'))
  const timer = setTimeout(() => reject(componentError('timeout')), timeout)
  // Le compteur de calcul est tenu dans le thread : celui-ci le double, au cas où il ne répondrait plus.
  const busySince = new Float64Array(busy)
  const watch = setInterval(() => {
    if (busySince[0]! > 0 && Date.now() - busySince[0]! > limits.compute + 2_000) reject(componentError('compute_limit'))
  }, 500)

  let calls = 0
  worker.on('message', (message: FromWorker) => {
    if (message.type === 'done') return resolve(parse(message.result))
    if (message.type === 'failed') return reject(failureOf(message))
    if (++calls > limits.calls) return reject(componentError('too_many_calls'))
    void answerCall(message.name, message.payload, { ...options, files, limits, signal: stop.signal }).then((answer) => {
      if (!stop.signal.aborted) worker.postMessage({ id: message.id, answer } satisfies ToWorker)
    })
  })
  worker.on('error', () => reject(componentError('crashed')))
  worker.on('exit', () => reject(componentError('exited')))
  signal?.addEventListener('abort', interrupt)
  if (signal?.aborted) interrupt()
  try {
    return await promise
  } finally {
    clearTimeout(timer)
    clearInterval(watch)
    signal?.removeEventListener('abort', interrupt)
    stop.abort()
    await worker.terminate()
  }
}

function failureOf({ reason, failure }: Extract<FromWorker, { type: 'failed' }>) {
  if (ANNOUNCED.has(failure as Failure)) return new ProviderError(failure as Failure, { code: 'component' })
  return componentError(reason)
}

type CallContext = SandboxOptions & { files: Map<string, StoredFile>; limits: Limits; signal: AbortSignal }

/** Répond à une demande du composant. Une erreur lui revient, sans détail de l'application. */
async function answerCall(name: string, payload: string, context: CallContext): Promise<string> {
  try {
    const asked = parse(payload)
    if (name === 'wait') {
      const time = typeof asked === 'number' && asked > 0 ? Math.min(asked, context.limits.wait) : 0
      await delay(time, undefined, { signal: context.signal })
      return JSON.stringify({ value: null })
    }
    if (name !== 'http') throw new OutboundError('unknown_call')
    return JSON.stringify({ value: await callHttp(asked, context) })
  } catch (error) {
    const known = error instanceof HttpFailure ? { status: error.status, failure: error.failure } : undefined
    const message = error instanceof OutboundError ? error.message : 'unreachable'
    // Un appel interdit est une faute du composant. Un serveur injoignable est une panne de l'IA.
    const failure = error instanceof OutboundError ? undefined : 'provider_error'
    return JSON.stringify({ error: known ? { message: `HTTP ${known.status}`, ...known } : { message, failure } })
  }
}

class HttpFailure extends Error {
  readonly status: number
  constructor(status: number) {
    super('http')
    this.status = status
  }
  get failure(): Failure | undefined {
    const { status } = this
    if (status === 401 || status === 403) return 'invalid_key'
    if (status === 402) return 'no_credit'
    if (status === 404) return 'model_unavailable'
    if (status === 429) return 'rate_limited'
    return status >= 500 ? 'provider_error' : undefined
  }
}

async function callHttp(asked: unknown, context: CallContext) {
  const { saveAs, ...request } = await readRequest(asked, context.files)
  const { hosts, key, testUrl, signal } = context
  const { status, headers, content, tooLarge } = await sendOutbound(request, { hosts, key, testUrl, signal })
  if (status >= 400) throw new HttpFailure(status)
  if (saveAs === undefined) return { status, headers, text: content.toString('utf8') }
  const { files } = context
  const kept = [...files.values()].reduce((total, file) => total + file.content.length, 0)
  const full = tooLarge || kept + content.length > 2 * MAX_OUTPUT_BYTES
  const file: StoredFile = { name: saveAs, content: full ? Buffer.alloc(0) : content, tooLarge: full }
  const ref = `fichier-${files.size + 1}`
  files.set(ref, file)
  return { status, headers, file: { name: saveAs, size: content.length, ref } }
}

/** Vérifie une demande `http`, et y met le contenu des fichiers désignés. */
async function readRequest(
  asked: unknown,
  files: Map<string, StoredFile>,
): Promise<OutboundRequest & { saveAs: string | undefined }> {
  if (!isRecord(asked)) throw new OutboundError('invalid_request')
  const { method = 'GET', url, headers = {}, json, text, form, file, saveAs } = asked
  const valid =
    typeof method === 'string' &&
    METHODS.has(method) &&
    typeof url === 'string' &&
    isRecord(headers) &&
    Object.values(headers).every((value) => typeof value === 'string') &&
    (saveAs === undefined || typeof saveAs === 'string') &&
    [json, text, form, file].filter((body) => body !== undefined).length <= 1
  if (!valid) throw new OutboundError('invalid_request')
  const request = { method, url, headers: headers as Record<string, string>, asFile: saveAs !== undefined, saveAs }

  const contentOf = (value: unknown): InputFile => {
    const found = isRecord(value) && typeof value.ref === 'string' ? files.get(value.ref) : undefined
    if (!found) throw new OutboundError('unknown_file')
    return found
  }
  if (json !== undefined) return { ...request, body: JSON.stringify(json), contentType: 'application/json' }
  if (typeof text === 'string') return { ...request, body: text }
  if (file !== undefined) return { ...request, body: contentOf(file).content }
  if (isRecord(form)) {
    const fields = Object.entries(form).flatMap(([name, value]) =>
      (Array.isArray(value) ? value : [value]).map((one): [string, string | InputFile] => [
        name,
        typeof one === 'string' ? one : contentOf(one),
      ]),
    )
    return { ...request, ...(await encodeForm(fields)) }
  }
  if (text !== undefined || form !== undefined) throw new OutboundError('invalid_request')
  return request
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
