import { readFileSync } from 'node:fs'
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
  /** L'IA a dépassé le nombre d'actions permises dans les applications. */
  | 'too_many_actions'
  | 'interrupted'
  | 'provider_error'
  /** Un composant installé échoue, ou dépasse une limite. */
  | 'component_error'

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
/** Applications permises pour un travail. L'IA ne fait que demander : Regissia contrôle et agit. */
export type RunTools = {
  /** Mode d'emploi et liste des actions, à joindre à la demande. */
  prompt: string
  /** Répond à l'appel d'une des fonctions TOOL_FUNCTIONS. Rend toujours un texte destiné à l'IA. */
  call(name: string, input: unknown): Promise<string>
}
export type RunInput = {
  model: string
  /** Contenu actuel de l'assistant, et sa copie chez le fournisseur s'il y a été envoyé. */
  skill: Skill & { remote?: RemoteSkill }
  request: string
  files: InputFile[]
  /** Absent si le travail n'utilise aucune application. */
  tools?: RunTools
  signal: AbortSignal
}
export type RunOutput = { answer: string; files: InputFile[]; filesSkipped: number }

/** Conservation d'un assistant chez le fournisseur. */
export type Storage = {
  /** Crée le skill, ou une nouvelle version de celui qui porte déjà cet identifiant. */
  upload(skill: Skill, existingId?: string): Promise<RemoteSkill>
  exists(remoteId: string): Promise<boolean>
}

/** Ce que Regissia demande à une IA, avec la clé d'un connecteur. */
export type Provider = {
  listModels(): Promise<Model[]>
  run(input: RunInput): Promise<RunOutput>
  /** Absent si l'IA ne conserve pas les assistants : ils lui sont transmis à chaque lancement. */
  storage?: Storage
}

export type ProviderOptions = {
  key: string
  /** Fausse IA locale, qui remplace le fournisseur pendant les tests. */
  testUrl: string | undefined
  onCleanupError: (error: unknown) => void
}

/** Présentation d'une IA, reprise dans les écrans et les messages. */
export type Presentation = {
  /** Nom connu des utilisateurs. */
  app: string
  /** Société qui reçoit les données et facture. */
  company: string
  /** Image SVG, montrée à côté du nom. Facultative pour un composant installé. */
  icon?: string
  /** Page où créer une clé d'API. */
  keyUrl: string
  /** Limite à signaler avant un lancement. */
  notice?: string
}

/**
 * Une IA fournie par Regissia. Pour en ajouter une : créer un dossier dans src/providers, dont
 * index.ts exporte cet objet par défaut. Rien d'autre n'est à modifier.
 */
export type Component = Presentation & {
  icon: string
  /** Définitif : les connecteurs enregistrés s'y réfèrent. */
  id: string
  /** `open` rend un `storage`. */
  keepsAssistants: boolean
  /** Ce modèle sait appeler les fonctions TOOL_FUNCTIONS. Vrai si l'information est inconnue. */
  usesTools(model: string): boolean
  open(options: ProviderOptions): Provider
}

/** Lit le fichier icon.svg placé à côté du composant : `readIcon(import.meta.url)`. */
export const readIcon = (component: string) => readFileSync(new URL('./icon.svg', component), 'utf8').trim()

const MAX_ICON = 10_000
/** L'écran ne montre une icône que comme une image : ni son code, ni ses liens n'agissent. */
export const isIcon = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_ICON && /^<svg\s[^]*<\/svg>$/.test(value)

export const MAX_OUTPUT_FILES = 20
export const MAX_OUTPUT_BYTES = 50 * 1_024 * 1_024

/** Demande transmise à l'IA. Le nom du skill évite qu'elle réponde sans le lire. */
export const promptFor = (skillName: string, request: string, tools?: RunTools) =>
  `Utilise le skill « ${skillName} » pour traiter la demande ci-dessous. ` +
  'Écris ta réponse finale en texte simple, sans mise en forme Markdown.\n\n' +
  (tools ? `${tools.prompt}\n\n` : '') +
  `Demande :\n${request}`

const text = (description: string) => ({ type: 'string', description }) as const
/** Les deux mêmes fonctions pour toutes les IA et toutes les applications. */
export const TOOL_FUNCTIONS = [
  {
    name: 'mode_emploi',
    description: 'Rend la description d’une action et les arguments qu’elle attend. À lire avant de s’en servir.',
    schema: {
      type: 'object' as const,
      properties: { outil: text('Identifiant de l’outil'), action: text('Nom exact de l’action') },
      required: ['outil', 'action'],
    },
  },
  {
    name: 'utiliser_outil',
    description: 'Fait une action dans une application, avec le compte de la personne, et rend la réponse.',
    schema: {
      type: 'object' as const,
      properties: {
        outil: text('Identifiant de l’outil'),
        action: text('Nom exact de l’action'),
        arguments: text('Arguments de l’action : un objet JSON, écrit dans un texte'),
      },
      required: ['outil', 'action', 'arguments'],
    },
  },
]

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
