import { posix } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import OpenAI, { toFile } from 'openai'
import type { Skill } from '../../skill.ts'
import {
  collectFiles,
  isMissing,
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

/** Familles sans rapport avec un assistant. OpenAI ne dit pas ce que chaque modèle sait faire. */
const UNRELATED =
  /embedding|tts|whisper|dall-e|image|realtime|audio|moderation|sora|transcribe|translate|babbage|davinci|instruct|live/

type Leftovers = { files: string[]; container?: string; response?: string }

export default {
  id: 'openai',
  app: 'ChatGPT',
  company: 'OpenAI',
  icon: readIcon(import.meta.url),
  keyUrl: 'https://platform.openai.com/api-keys',
  keepsAssistants: true,
  open,
} satisfies Component

function open({ key, testUrl, onCleanupError }: ProviderOptions): Provider {
  const baseURL = testUrl ? `${testUrl}/openai/v1` : 'https://api.openai.com/v1'
  /** Délai entre deux lectures de l'état d'un travail. */
  const pollInterval = testUrl ? 20 : 3_000
  // Tout est donné ici : sinon, la bibliothèque lirait d'autres accès dans l'environnement.
  const client = new OpenAI({
    apiKey: key,
    organization: null,
    project: null,
    baseURL,
    logLevel: 'off',
    timeout: 60_000,
  })

  return {
    async listModels() {
      try {
        const models = []
        for await (const { id } of client.models.list()) {
          if (!UNRELATED.test(id)) models.push({ id, label: id })
        }
        return models.sort((a, b) => a.id.localeCompare(b.id))
      } catch (error) {
        throw translate(error)
      }
    },

    storage: {
      async upload(skill: Skill, existingId?: string) {
        try {
          const files = await filesOf(skill)
          if (existingId) {
            try {
              const { version } = await client.skills.versions.create(existingId, { files })
              return { remoteId: existingId, remoteVersion: version }
            } catch (error) {
              // Supprimé chez le fournisseur : il est recréé.
              if (!isMissing(error)) throw error
            }
          }
          const created = await client.skills.create({ files })
          return { remoteId: created.id, remoteVersion: created.latest_version }
        } catch (error) {
          throw translate(error)
        }
      },

      async exists(remoteId) {
        try {
          await client.skills.retrieve(remoteId)
          return true
        } catch (error) {
          if (isMissing(error)) return false
          throw translate(error)
        }
      },
    },

    async run(input) {
      const leftovers: Leftovers = { files: [] }
      try {
        return await execute(client, input, leftovers, pollInterval)
      } catch (error) {
        if (input.signal.aborted && leftovers.response) {
          await client.responses.cancel(leftovers.response).catch(onCleanupError)
        }
        throw translate(error, input.signal)
      } finally {
        const { files, container, response } = leftovers
        for (const id of files) await client.files.delete(id).catch(onCleanupError)
        if (container) await client.containers.delete(container).catch(onCleanupError)
        if (response) await client.responses.delete(response).catch(onCleanupError)
      }
    },
  }
}

/** Fichiers du skill, dans un même dossier à son nom. */
const filesOf = ({ name, files }: Skill) =>
  Promise.all(files.map(({ path, content }) => toFile(Buffer.from(content), `${name}/${path}`)))

/** `leftovers` reçoit ce qu'il faudra effacer ensuite chez le fournisseur. */
async function execute(
  client: OpenAI,
  { model, skill, request, files, signal }: RunInput,
  leftovers: Leftovers,
  pollInterval: number,
): Promise<RunOutput> {
  const { remoteId, remoteVersion } = skill.remote!
  for (const { name, content } of files) {
    const file = await client.files.create({ file: await toFile(content, name), purpose: 'user_data' }, { signal })
    leftovers.files.push(file.id)
  }
  const container = await client.containers.create(
    {
      name: skill.name,
      file_ids: leftovers.files,
      skills: [{ type: 'skill_reference', skill_id: remoteId, version: remoteVersion }],
      expires_after: { anchor: 'last_active_at', minutes: 20 },
    },
    { signal },
  )
  leftovers.container = container.id

  let response = await client.responses.create(
    {
      model,
      background: true,
      input: promptFor(skill.name, request),
      tools: [
        { type: 'shell', environment: { type: 'container_reference', container_id: container.id } },
        { type: 'web_search' },
      ],
    },
    { signal },
  )
  leftovers.response = response.id
  while (response.status === 'queued' || response.status === 'in_progress') {
    await wait(pollInterval, undefined, { signal })
    response = await client.responses.retrieve(response.id, {}, { signal })
  }

  const refused = response.output.some(
    (item) => item.type === 'message' && item.content.some(({ type }) => type === 'refusal'),
  )
  if (refused || response.incomplete_details?.reason === 'content_filter') throw new ProviderError('refused')
  if (response.status === 'incomplete') throw new ProviderError('too_long')
  if (response.status !== 'completed') {
    const code = response.error?.code
    throw new ProviderError(code === 'rate_limit_exceeded' ? 'rate_limited' : 'provider_error', { code })
  }

  const found = []
  for await (const { id, path, bytes, source } of client.containers.files.list(container.id, {}, { signal })) {
    if (source !== 'assistant') continue
    const download = () => client.containers.files.content.retrieve(id, { container_id: container.id }, { signal })
    found.push({ name: posix.basename(path), size: bytes, download })
  }
  return { answer: response.output_text.trim(), ...(await collectFiles(found)) }
}
