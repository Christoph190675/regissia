import { parentPort, workerData } from 'node:worker_threads'
import { getQuickJS, type QuickJSHandle } from 'quickjs-emscripten'

/**
 * Exécute une action d'un composant installé, puis disparaît. Ce thread ne connaît ni la clé, ni
 * l'organisation : le composant n'a que QuickJS, et `call`, qui passe ses demandes à sandbox.ts.
 */
export type Task = { source: string; action: string; input: unknown; memory: number; compute: number; busy: SharedArrayBuffer }
export type FromWorker =
  | { type: 'call'; id: number; name: string; payload: string }
  | { type: 'done'; result: string }
  | { type: 'failed'; reason: 'not_loadable' | 'limit' | 'error'; failure?: string }
export type ToWorker = { id: number; answer: string }

/** Fonctions données au composant. Chaque échange avec l'application est un texte JSON. */
const PRELUDE = `(() => {
  const { parse, stringify } = JSON
  const call = globalThis.__call
  delete globalThis.__call
  const ask = async (name, payload) => {
    const { error, value } = parse(await call(name, stringify(payload ?? null)))
    if (error) throw Object.assign(new Error(error.message), error)
    return value
  }
  globalThis.http = async (request) => {
    const response = await ask('http', request)
    if (typeof response.text === 'string') {
      try { response.json = parse(response.text) } catch {}
    }
    return response
  }
  globalThis.wait = (ms) => ask('wait', ms)
  globalThis.fail = (failure) => { throw Object.assign(new Error('fail'), { failure }) }
  const ACTIONS = ['listModels', 'run', 'upload', 'exists']
  globalThis.__start = async (component, action, input) => {
    if (action !== 'describe') return stringify((await component[action](parse(input))) ?? null)
    const { id, app, company, icon, keyUrl, hosts, notice } = component ?? {}
    const actions = ACTIONS.filter((name) => typeof component?.[name] === 'function')
    return stringify({ id, app, company, icon, keyUrl, hosts, notice, actions })
  }
})()`

const port = parentPort!
const { source, action, input, memory, compute, busy } = workerData as Task
const busySince = new Float64Array(busy)
const send = (message: FromWorker) => port.postMessage(message)

const quickjs = await getQuickJS()
const runtime = quickjs.newRuntime({ memoryLimitBytes: memory, maxStackSizeBytes: 512 * 1_024 })
const vm = runtime.newContext()

let spent = 0
let entered: number | undefined
runtime.setInterruptHandler(() => entered !== undefined && spent + performance.now() - entered > compute)

/**
 * Donne la main au composant, en comptant son temps de calcul. sandbox.ts surveille `busySince`.
 * Lire une propriété d'un de ses objets lui donne aussi la main : elle peut être calculée.
 */
function enter<T>(work: () => T): T {
  const start = performance.now()
  entered = start
  busySince[0] = Date.now()
  try {
    return work()
  } finally {
    busySince[0] = 0
    entered = undefined
    spent += performance.now() - start
  }
}

const waiting = new Map<number, (answer: string) => void>()
let calls = 0
const call = vm.newFunction('call', (name, payload) => {
  const promise = vm.newPromise()
  const id = ++calls
  waiting.set(id, (answer) => {
    const value = vm.newString(answer)
    promise.resolve(value)
    value.dispose()
  })
  send({ type: 'call', id, name: vm.getString(name), payload: vm.getString(payload) })
  return promise.handle
})
vm.setProp(vm.global, '__call', call)

function failed(error: QuickJSHandle, reason: 'not_loadable' | 'error') {
  if (spent > compute) return send({ type: 'failed', reason: 'limit' })
  const read = (key: string) =>
    enter(() => {
      const handle = vm.getProp(error, key)
      return vm.typeof(handle) === 'string' ? vm.getString(handle).slice(0, 200) : ''
    })
  // Le message peut contenir des données : seules la raison annoncée et la limite atteinte sortent.
  if (read('name') === 'InternalError') return send({ type: 'failed', reason: 'limit' })
  return send({ type: 'failed', reason, failure: read('failure') })
}

let result: QuickJSHandle | undefined

/** Fait avancer le composant, puis rend son résultat s'il est prêt. */
function advance() {
  const jobs = enter(() => runtime.executePendingJobs())
  if (jobs.error) return failed(jobs.error, 'error')
  const state = vm.getPromiseState(result!)
  if (state.type === 'fulfilled') return send({ type: 'done', result: vm.getString(state.value) })
  if (state.type === 'rejected') return failed(state.error, 'error')
  // Plus rien ne le fera avancer.
  if (waiting.size === 0) send({ type: 'failed', reason: 'error' })
}

function start() {
  vm.unwrapResult(vm.evalCode(PRELUDE)).dispose()
  const begin = vm.getProp(vm.global, '__start')
  const removed = vm.evalCode('delete globalThis.__start')
  vm.unwrapResult(removed).dispose()

  const loaded = enter(() => vm.evalCode(source, 'composant.js', { type: 'module' }))
  if (loaded.error) return failed(loaded.error, 'not_loadable')
  let exported = loaded.value
  const state = vm.getPromiseState(exported)
  if (state.type === 'rejected') return failed(state.error, 'not_loadable')
  // Un module qui attend quelque chose avant même d'être utilisé n'est pas accepté.
  if (state.type === 'pending') return send({ type: 'failed', reason: 'not_loadable' })
  exported = state.value

  const component = enter(() => vm.getProp(exported, 'default'))
  const args = [component, vm.newString(action), vm.newString(JSON.stringify(input ?? null))]
  const started = enter(() => vm.callFunction(begin, vm.undefined, ...args))
  if (started.error) return failed(started.error, 'error')
  result = started.value
  advance()
}

port.on('message', ({ id, answer }: ToWorker) => {
  waiting.get(id)?.(answer)
  waiting.delete(id)
  advance()
})
start()
