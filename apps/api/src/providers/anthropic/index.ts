import Anthropic, { toFile } from '@anthropic-ai/sdk'
import type { Skill } from '../../skill.ts'
import {
  collectFiles,
  isMissing,
  promptFor,
  ProviderError,
  readIcon,
  TOOL_FUNCTIONS,
  translate,
  type Component,
  type Provider,
  type ProviderOptions,
  type RunInput,
  type RunOutput,
} from '../provider.ts'

const MAX_TOKENS = 64_000
/** L'IA rend la main pendant un long travail : on lui demande de continuer, mais pas sans fin. */
const MAX_PAUSES = 10
const RUN_TIMEOUT = 30 * 60_000

export default {
  id: 'anthropic',
  app: 'Claude',
  company: 'Anthropic',
  icon: readIcon(import.meta.url),
  keyUrl: 'https://platform.claude.com/settings/keys',
  keepsAssistants: true,
  usesTools: () => true,
  open,
} satisfies Component

function open({ key, testUrl, onCleanupError }: ProviderOptions): Provider {
  const baseURL = testUrl ? `${testUrl}/anthropic` : 'https://api.anthropic.com'
  // Tout est donné ici : sinon, la bibliothèque lirait d'autres accès dans l'environnement.
  const client = new Anthropic({ apiKey: key, authToken: null, baseURL, logLevel: 'off', timeout: 60_000 })

  return {
    async listModels() {
      try {
        const models = []
        for await (const model of client.models.list({ limit: 100 })) {
          const execution = model.capabilities?.server_tools?.code_execution
          if (execution?.supported !== false) models.push({ id: model.id, label: model.display_name })
        }
        return models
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
              const version = await client.skills.versions.create(existingId, { files })
              return { remoteId: existingId, remoteVersion: version.id }
            } catch (error) {
              // Supprimé chez le fournisseur : il est recréé.
              if (!isMissing(error)) throw error
            }
          }
          const created = await client.skills.create({ files, display_name: skill.name })
          return { remoteId: created.id, remoteVersion: created.latest_version_id }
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
      const remoteFiles: string[] = []
      try {
        return await execute(client, input, remoteFiles)
      } catch (error) {
        throw translate(error, input.signal)
      } finally {
        for (const id of remoteFiles) await client.files.delete(id).catch(onCleanupError)
      }
    },
  }
}

/** Fichiers du skill, dans un même dossier à son nom. */
const filesOf = ({ name, files }: Skill) =>
  Promise.all(files.map(({ path, content }) => toFile(Buffer.from(content), `${name}/${path}`)))

/** `remoteFiles` reçoit les fichiers à effacer ensuite chez le fournisseur. */
async function execute(client: Anthropic, input: RunInput, remoteFiles: string[]): Promise<RunOutput> {
  const { model, skill, request, files, tools, signal } = input
  const { remoteId, remoteVersion } = skill.remote!
  const uploads: Anthropic.ContainerUploadBlockParam[] = []
  for (const { name, content } of files) {
    const { id } = await client.files.upload({ file: await toFile(content, name) }, { signal })
    remoteFiles.push(id)
    uploads.push({ type: 'container_upload', file_id: id })
  }

  const { max_tokens } = await client.models.retrieve(model, {}, { signal })
  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: [{ type: 'text', text: promptFor(skill.name, request, tools) }, ...uploads] },
  ]
  const outputs = new Set<string>()
  let containerId: string | undefined
  let pauses = 0
  for (;;) {
    const message = await client.messages
      .stream(
        {
          model,
          max_tokens: Math.min(max_tokens ?? MAX_TOKENS, MAX_TOKENS),
          container: {
            ...(containerId && { id: containerId }),
            skills: [{ type: 'custom', skill_id: remoteId, version: remoteVersion }],
          },
          // Cette version de la recherche est acceptée par tous les modèles proposés.
          tools: [
            { type: 'code_execution_20260521', name: 'code_execution' },
            { type: 'web_search_20250305', name: 'web_search' },
            // Appelées par l'IA elle-même, jamais par le code qu'elle écrit : chaque demande passe par Regissia.
            ...(tools
              ? TOOL_FUNCTIONS.map(({ name, description, schema }) => ({ name, description, input_schema: schema }))
              : []),
          ],
          messages,
        },
        { signal, timeout: RUN_TIMEOUT },
      )
      .finalMessage()
    containerId = message.container?.id ?? containerId
    for (const id of producedFiles(message.content)) {
      if (!outputs.has(id)) remoteFiles.push(id)
      outputs.add(id)
    }

    if (message.stop_reason === 'tool_use' && tools) {
      const results: Anthropic.ToolResultBlockParam[] = []
      for (const block of message.content) {
        if (block.type !== 'tool_use') continue
        results.push({ type: 'tool_result', tool_use_id: block.id, content: await tools.call(block.name, block.input) })
      }
      messages.push({ role: 'assistant', content: message.content }, { role: 'user', content: results })
      continue
    }
    if (message.stop_reason === 'pause_turn' && pauses++ < MAX_PAUSES) {
      messages.push({ role: 'assistant', content: message.content })
      continue
    }
    if (message.stop_reason === 'refusal') throw new ProviderError('refused')
    if (message.stop_reason !== 'end_turn') {
      throw new ProviderError('too_long', { stopReason: message.stop_reason })
    }
    const found = []
    for (const id of outputs) {
      const { filename, size_bytes } = await client.files.retrieveMetadata(id, {}, { signal })
      found.push({ name: filename, size: size_bytes, download: () => client.files.download(id, {}, { signal }) })
    }
    return { answer: finalText(message.content), ...(await collectFiles(found)) }
  }
}

function producedFiles(content: Anthropic.ContentBlock[]): string[] {
  return content.flatMap((block) => {
    if (block.type !== 'bash_code_execution_tool_result' && block.type !== 'code_execution_tool_result') return []
    return 'content' in block.content ? block.content.content.map(({ file_id }) => file_id) : []
  })
}

/** Texte écrit après la dernière action de l'IA. Ce qui précède raconte seulement son travail. */
function finalText(content: Anthropic.ContentBlock[]): string {
  const last = content.findLastIndex(({ type }) => type !== 'text')
  const textOf = (blocks: Anthropic.ContentBlock[]) =>
    blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('').trim()
  return textOf(content.slice(last + 1)) || textOf(content)
}
