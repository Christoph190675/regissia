import { extname } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { GoogleGenAI } from '@google/genai'
import {
  collectFiles,
  promptFor,
  ProviderError,
  readIcon,
  translate,
  type Component,
  type Provider,
  type ProviderOptions,
  type RunInput,
  type RunOutput,
} from '../provider.ts'

/** Agent géré de Google, en préversion : seul à utiliser un skill avec du code et la recherche web. */
const AGENT = 'antigravity-preview-09-2026'
/** Modèles acceptés par cet agent. Google ne le dit que dans sa documentation. */
const MODELS = new Set(['gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'])
const INPUTS = 'workspace/fichiers-joints'
const OUTPUTS = 'workspace/resultats'

export default {
  id: 'gemini',
  app: 'Gemini',
  company: 'Google',
  icon: readIcon(import.meta.url),
  keyUrl: 'https://aistudio.google.com/apikey',
  notice: 'Pour l’instant, Gemini ne lit que les textes et les images : ni PDF, ni document de bureautique.',
  keepsAssistants: false,
  open,
} satisfies Component

type Leftovers = { environment?: string; interaction?: string }

function open({ key, testUrl, onCleanupError }: ProviderOptions): Provider {
  // Tout est donné ici : sinon, la bibliothèque lirait d'autres accès dans l'environnement.
  const client = new GoogleGenAI({
    apiKey: key,
    vertexai: false,
    apiVersion: 'v1beta',
    httpOptions: { baseUrl: testUrl ? `${testUrl}/gemini` : 'https://generativelanguage.googleapis.com', timeout: 60_000 },
  })
  /** Délai entre deux lectures de l'état d'un travail. */
  const pollInterval = testUrl ? 20 : 3_000

  return {
    async listModels() {
      try {
        const models = []
        for await (const { name = '', displayName } of await client.models.list()) {
          const id = name.replace('models/', '')
          if (MODELS.has(id)) models.push({ id, label: displayName ?? id })
        }
        return models
      } catch (error) {
        throw explain(error)
      }
    },

    async run(input) {
      const leftovers: Leftovers = {}
      try {
        return await execute(client, input, leftovers, pollInterval)
      } catch (error) {
        if (input.signal.aborted && leftovers.interaction) {
          await client.interactions.cancel(leftovers.interaction).catch(onCleanupError)
        }
        throw explain(error, input.signal)
      } finally {
        const { environment, interaction } = leftovers
        if (interaction) await client.interactions.delete(interaction).catch(onCleanupError)
        if (environment) await client.environments.delete(environment).catch(onCleanupError)
      }
    },
  }
}

/** `leftovers` reçoit ce qu'il faudra effacer ensuite chez Google. */
async function execute(
  client: GoogleGenAI,
  { model, skill, request, files, signal }: RunInput,
  leftovers: Leftovers,
  pollInterval: number,
): Promise<RunOutput> {
  // Cette bibliothèque n'accepte pas partout un signal d'arrêt : il est vérifié entre deux appels.
  const environment = await client.environments.create({
    sources: skill.files.map(({ path, content }) => ({
      type: 'inline',
      target: `/.agents/skills/${skill.name}/${path}`,
      content,
    })),
  })
  leftovers.environment = environment.id
  const names = new Set<string>()
  for (const { name, content } of files) {
    signal.throwIfAborted()
    const path = `${INPUTS}/${uniqueName(name, names)}`
    await client.environments.files.upload({
      environment: environment.id,
      path,
      file: new Uint8Array(content),
      mime_type: 'application/octet-stream',
    })
  }

  signal.throwIfAborted()
  const joined = files.length > 0 ? `\n\nLes fichiers joints sont dans /${INPUTS}.` : ''
  let work = await client.interactions.create({
    agent: AGENT,
    agent_config: { type: 'antigravity', model },
    environment: environment.id,
    input: `${promptFor(skill.name, request)}${joined}\n\nRange les fichiers à remettre dans /${OUTPUTS}.`,
    background: true,
  })
  leftovers.interaction = work.id
  while (work.status === 'queued' || work.status === 'in_progress') {
    await wait(pollInterval, undefined, { signal })
    work = await client.interactions.get(work.id)
  }
  if (work.status === 'incomplete' || work.status === 'budget_exceeded') throw new ProviderError('too_long')
  if (work.status !== 'completed') throw new ProviderError('provider_error', { code: work.status })

  const found = []
  for (const { name = '', path = '', size_bytes } of await listOutputs(client, environment.id)) {
    const download = async () =>
      new Response(new Uint8Array(await client.environments.files.download({ environment: environment.id, path })))
    found.push({ name, size: Number(size_bytes ?? 0), download })
  }
  return { answer: (work.output_text ?? '').trim(), ...(await collectFiles(found)) }
}

async function listOutputs(client: GoogleGenAI, environment: string) {
  try {
    const { files = [] } = await client.environments.files.list({ environment, path: OUTPUTS, recursive: true })
    return files.filter(({ type }) => type?.toUpperCase() !== 'DIRECTORY')
  } catch (error) {
    // L'IA n'a produit aucun fichier : le dossier n'existe pas.
    if ((error as { status?: unknown }).status === 404) return []
    throw error
  }
}

/** Nom sans dossier, différent des précédents. */
function uniqueName(name: string, taken: Set<string>): string {
  const extension = extname(name)
  const base = name.slice(0, name.length - extension.length)
  let unique = name
  for (let copy = 2; taken.has(unique); copy++) unique = `${base} (${copy})${extension}`
  taken.add(unique)
  return unique
}

/** Google répond 400, et non 401, à une clé inconnue. */
function explain(error: unknown, signal?: AbortSignal): ProviderError {
  if (!signal?.aborted && error instanceof Error && /API.key.(not.valid|invalid|expired)/i.test(error.message)) {
    return new ProviderError('invalid_key', { status: 400 })
  }
  return translate(error, signal)
}
