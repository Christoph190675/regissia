import { createHash } from 'node:crypto'
import {
  isIcon,
  MAX_OUTPUT_BYTES,
  MAX_OUTPUT_FILES,
  promptFor,
  type Presentation,
  type Provider,
  type ProviderOptions,
} from '../providers/provider.ts'
import { asOneText } from '../skill.ts'
import { componentError, isRecord, runInSandbox, type Action, type SandboxOptions, type StoredFile } from './sandbox.ts'

const SHORT = 60_000
const LONG = 30 * 60_000
const MAX_MODELS = 500
const MAX_ANSWER = 1_000_000
const MAX_HOSTS = 5
export const MAX_SOURCE = 1_024 * 1_024

export type Description = Presentation & { slug: string; hosts: string[]; keepsAssistants: boolean }
export type Problem = { problem: 'not_loadable' } | { problem: 'missing_field' | 'invalid_field'; field: string }

export const fingerprintOfSource = (source: string) => createHash('sha256').update(source).digest('hex')

// Une ligne lisible, sans caractère invisible qui changerait l'apparence du texte autour.
const isLine = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && value.trim() !== '' && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)
// Un nom de domaine complet. Le dernier mot a des lettres, donc jamais une adresse IP.
const isHost = (value: unknown) =>
  typeof value === 'string' &&
  value.length <= 253 &&
  /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/.test(value)

function isPage(value: unknown) {
  const url = typeof value === 'string' && value.length <= 500 ? URL.parse(value) : null
  return url?.protocol === 'https:' && !url.username && !url.password
}

/** Lit la présentation d'un fichier, sans lui donner accès à quoi que ce soit. */
export async function describeSource(owner: string, source: string): Promise<{ description: Description } | Problem> {
  let read: unknown
  try {
    read = await runInSandbox({ owner, source, hosts: [], key: '' }, { name: 'describe', timeout: 15_000 })
  } catch {
    return { problem: 'not_loadable' }
  }
  if (source.includes('\0') || !isRecord(read) || !Array.isArray(read.actions)) return { problem: 'not_loadable' }
  const { id, app, company, icon, keyUrl, hosts, notice, actions } = read
  const list = Array.isArray(hosts) ? [...new Set<unknown>(hosts)] : []
  const checks: [string, unknown, boolean][] = [
    ['id', id, typeof id === 'string' && /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/.test(id)],
    ['app', app, isLine(app, 60)],
    ['company', company, isLine(company, 60)],
    ['keyUrl', keyUrl, isPage(keyUrl)],
    ['hosts', hosts, list.length > 0 && list.length <= MAX_HOSTS && list.every(isHost)],
    ['listModels', actions.includes('listModels') || undefined, true],
    ['run', actions.includes('run') || undefined, true],
  ]
  if (icon !== undefined) checks.push(['icon', icon, isIcon(icon)])
  if (notice !== undefined) checks.push(['notice', notice, isLine(notice, 200)])
  // L'envoi et la vérification vont ensemble.
  if (actions.includes('upload') !== actions.includes('exists')) {
    checks.push([actions.includes('upload') ? 'exists' : 'upload', undefined, false])
  }
  for (const [field, value, valid] of checks) {
    if (value === undefined) return { problem: 'missing_field', field }
    if (!valid) return { problem: 'invalid_field', field }
  }
  return {
    description: {
      slug: id as string,
      app: app as string,
      company: company as string,
      keyUrl: URL.parse(keyUrl as string)!.href,
      hosts: list as string[],
      ...(icon !== undefined && { icon: icon as string }),
      ...(notice !== undefined && { notice: notice as string }),
      keepsAssistants: actions.includes('upload'),
    },
  }
}

/** Même usage qu'une IA fournie, mais chaque action passe par l'espace fermé et sa réponse est vérifiée. */
export function openInstalled(
  { owner, source, hosts, keepsAssistants }: Pick<SandboxOptions, 'owner' | 'source' | 'hosts'> & { keepsAssistants: boolean },
  { key, testUrl }: ProviderOptions,
): Provider {
  const act = (action: Action) => runInSandbox({ owner, source, hosts, key, testUrl }, action)
  const provider: Provider = {
    async listModels() {
      const models = await act({ name: 'listModels', timeout: SHORT })
      if (!Array.isArray(models) || models.length > MAX_MODELS) throw componentError('invalid_answer')
      return models.map((model: unknown) => {
        if (!isRecord(model) || !isLine(model.id, 200)) throw componentError('invalid_answer')
        return { id: model.id, label: isLine(model.label, 200) ? model.label : model.id }
      })
    },

    async run({ model, skill, request, files, signal }) {
      const stored = new Map<string, StoredFile>(files.map((file, index) => [`joint-${index + 1}`, file]))
      const { remote, name } = skill
      const answer = await act({
        name: 'run',
        input: {
          model,
          skill: { name, content: asOneText(skill), ...remote },
          prompt: promptFor(name, request),
          files: [...stored].map(([ref, file]) => ({ name: file.name, size: file.content.length, ref })),
        },
        files: stored,
        timeout: LONG,
        signal,
      })
      if (!isRecord(answer) || typeof answer.answer !== 'string' || answer.answer.length > MAX_ANSWER) {
        throw componentError('invalid_answer')
      }
      const returned = answer.files === undefined ? [] : answer.files
      if (!Array.isArray(returned)) throw componentError('invalid_answer')
      const kept: StoredFile[] = []
      let total = 0
      for (const one of returned) {
        const file = isRecord(one) && typeof one.ref === 'string' ? stored.get(one.ref) : undefined
        if (!file) throw componentError('unknown_file')
        if (file.tooLarge || kept.length >= MAX_OUTPUT_FILES || total + file.content.length > MAX_OUTPUT_BYTES) continue
        total += file.content.length
        kept.push(file)
      }
      return {
        answer: answer.answer,
        files: kept.map(({ name, content }) => ({ name, content })),
        filesSkipped: returned.length - kept.length,
      }
    },
  }
  if (!keepsAssistants) return provider
  return {
    ...provider,
    storage: {
      async upload(skill, remoteId) {
        const sent = await act({ name: 'upload', input: { skill: { name: skill.name, content: asOneText(skill) }, ...(remoteId && { remoteId }) }, timeout: SHORT })
        if (!isRecord(sent) || !isLine(sent.remoteId, 500) || !isLine(sent.remoteVersion, 500)) {
          throw componentError('invalid_answer')
        }
        return { remoteId: sent.remoteId, remoteVersion: sent.remoteVersion }
      },
      exists: async (remoteId) => (await act({ name: 'exists', input: { remoteId }, timeout: SHORT })) === true,
    },
  }
}
