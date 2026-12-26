import type { Skill } from '../skill.ts'

/** Raisons d'échec, expliquées en français par l'application. */
export type Failure =
  | 'invalid_key'
  | 'no_credit'
  | 'rate_limited'
  | 'model_unavailable'
  | 'skill_missing'
  | 'refused'
  | 'too_long'
  | 'interrupted'
  | 'provider_error'

/** Erreur d'un fournisseur, traduite. `detail` va au journal : ni clé, ni message d'origine. */
export class ProviderError extends Error {
  override name = 'ProviderError'
  readonly failure: Failure
  readonly detail: { status?: unknown }
  constructor(failure: Failure, detail: Record<string, unknown> = {}) {
    super(failure)
    this.failure = failure
    this.detail = detail
  }
}

export type Model = { id: string; label: string }
export type RemoteSkill = { remoteId: string; remoteVersion: string }
export type InputFile = { name: string; content: Buffer }
export type RunInput = {
  model: string
  skill: RemoteSkill & { name: string }
  request: string
  files: InputFile[]
  signal: AbortSignal
}
export type RunOutput = { answer: string; files: InputFile[]; filesSkipped: number }

/** Ce que Regissia demande à une IA, avec la clé d'un connecteur. */
export type Provider = {
  listModels(): Promise<Model[]>
  /** Crée le skill, ou une nouvelle version de celui qui porte déjà cet identifiant. */
  upload(skill: Skill, existingId?: string): Promise<RemoteSkill>
  exists(remoteId: string): Promise<boolean>
  run(input: RunInput): Promise<RunOutput>
}

export type ProviderOptions = { key: string; baseURL: string; onCleanupError: (error: unknown) => void }

export const MAX_OUTPUT_FILES = 20
export const MAX_OUTPUT_BYTES = 50 * 1_024 * 1_024

/** Demande transmise à l'IA. Le nom du skill évite qu'elle réponde sans le lire. */
export const promptFor = (skillName: string, request: string) =>
  `Utilise le skill « ${skillName} » pour traiter la demande ci-dessous. ` +
  'Écris ta réponse finale en texte simple, sans mise en forme Markdown.\n\n' +
  `Demande :\n${request}`

type HttpError = { status?: unknown; type?: unknown; code?: unknown; requestID?: unknown }

/** Traduit une erreur des bibliothèques officielles, qui ont la même forme. */
export function translate(error: unknown, signal?: AbortSignal): ProviderError {
  if (error instanceof ProviderError) return error
  if (signal?.aborted) return new ProviderError('interrupted')
  const { status, type, code, requestID } = (error instanceof Error ? error : {}) as HttpError
  const detail = { type: error instanceof Error ? error.constructor.name : typeof error, status, code: code ?? type, requestID }
  if (status === 401 || status === 403) return new ProviderError('invalid_key', detail)
  if (status === 402 || type === 'billing_error' || code === 'insufficient_quota') {
    return new ProviderError('no_credit', detail)
  }
  // Selon les cas, le manque de crédit et une demande trop longue n'ont pas de code à eux.
  if (status === 400 && error instanceof Error) {
    if (/credit balance/i.test(error.message)) return new ProviderError('no_credit', detail)
    if (/too long|context.length/i.test(error.message)) return new ProviderError('too_long', detail)
  }
  if (status === 429) return new ProviderError('rate_limited', detail)
  if (status === 404) return new ProviderError('model_unavailable', detail)
  return new ProviderError('provider_error', detail)
}

export const isMissing = (error: unknown) => (error as HttpError | null)?.status === 404

/** Garde les fichiers produits dans la limite prévue, sans télécharger les autres. */
export async function collectFiles(
  found: { name: string; size: number; download: () => Promise<Response> }[],
): Promise<Pick<RunOutput, 'files' | 'filesSkipped'>> {
  const files: InputFile[] = []
  let total = 0
  for (const { name, size, download } of found) {
    if (files.length >= MAX_OUTPUT_FILES || total + size > MAX_OUTPUT_BYTES) continue
    files.push({ name, content: Buffer.from(await (await download()).arrayBuffer()) })
    total += size
  }
  return { files, filesSkipped: found.length - files.length }
}
