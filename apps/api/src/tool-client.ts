import {
  Client,
  ProtocolError,
  SdkHttpError,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type CallToolResult,
} from '@modelcontextprotocol/client'
import { addressOf, type Tool } from './tools/tool.ts'

const LIST_TIMEOUT = 20_000
const CALL_TIMEOUT = 60_000
export const MAX_ANSWER = 100_000
/** Un nom qui n'a pas cette forme pourrait se faire passer pour une consigne. */
const ACTION_NAME = /^[\w./-]{1,128}$/

/** Action proposée par un outil au compte d'une personne. */
export type Action = {
  name: string
  title: string
  description: string
  /** Modification, ou action que Regissia n'a pas vérifiée comme une consultation. */
  changes: boolean
  /** Arguments attendus, au format JSON Schema. */
  schema: unknown
}

/**
 * `unauthorized` : l'application ne reconnaît pas l'accès, et n'a rien fait. `refused` : elle a répondu
 * par un refus. `unavailable` : la demande n'est pas partie. `unanswered` : partie, sans réponse claire.
 */
export type ToolFailure = 'unauthorized' | 'refused' | 'unavailable' | 'unanswered'
export class ToolError extends Error {
  override name = 'ToolError'
  readonly failure: ToolFailure
  constructor(failure: ToolFailure, message: string = failure) {
    super(message)
    this.failure = failure
  }
}

/** Seul endroit qui parle MCP. `token` est l'accès de la personne ; il ne va qu'à l'application. */
export function createToolClient(testUrl: string | undefined) {
  async function connected<T>(tool: Tool, token: string, signal: AbortSignal, use: (client: Client) => Promise<T>) {
    // Sans déclarer savoir répondre à une question : l'application refuse alors l'action qui en pose une.
    const client = new Client({ name: 'Regissia', version: '1.0.0' })
    const transport = new StreamableHTTPClientTransport(new URL(addressOf(tool.url, testUrl)), {
      authProvider: { token: async () => token },
      requestInit: { signal },
    })
    try {
      await client.connect(transport, { signal }).catch((error: unknown) => {
        throw isUnauthorized(error) ? new ToolError('unauthorized') : new ToolError('unavailable', reasonOf(error))
      })
      return await use(client)
    } finally {
      // Seulement de la politesse envers l'application : un échec ne change rien au résultat.
      await transport.terminateSession().catch(() => undefined)
      await client.close().catch(() => undefined)
    }
  }

  return {
    async list(tool: Tool, token: string, signal?: AbortSignal): Promise<Action[]> {
      const limit = limited(LIST_TIMEOUT, signal)
      return connected(tool, token, limit, async (client) => {
        const { tools } = await client.listTools(undefined, { signal: limit }).catch((error: unknown) => {
          throw isUnauthorized(error) ? new ToolError('unauthorized') : new ToolError('unavailable', reasonOf(error))
        })
        return tools
          .filter(({ name }) => ACTION_NAME.test(name))
          .map(({ name, title, annotations, description = '', inputSchema }) => ({
            name,
            title: oneLine(title ?? annotations?.title ?? '', 200) || name,
            description,
            changes: !tool.reads.includes(name),
            schema: inputSchema,
          }))
      })
    },

    /** Fait une action, une seule fois. Rend le texte de la réponse. */
    async call(tool: Tool, token: string, action: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const limit = limited(CALL_TIMEOUT, signal)
      return connected(tool, token, limit, async (client) => {
        let result: CallToolResult
        try {
          result = await client.callTool({ name: action, arguments: args }, { signal: limit, timeout: CALL_TIMEOUT })
        } catch (error) {
          if (isUnauthorized(error)) throw new ToolError('unauthorized')
          // Une réponse 4xx est un refus clair. Au-delà, l'action a pu être faite.
          const refused = error instanceof ProtocolError || (error instanceof SdkHttpError && error.status >= 400 && error.status < 500)
          throw new ToolError(refused ? 'refused' : 'unanswered', refused ? reasonOf(error) : undefined)
        }
        const text = cut(textOf(result))
        if (result.isError) throw new ToolError('refused', text)
        return text
      })
    },
  }
}

export type ToolClient = ReturnType<typeof createToolClient>

const limited = (duration: number, signal: AbortSignal | undefined) =>
  AbortSignal.any([AbortSignal.timeout(duration), ...(signal ? [signal] : [])])

const isUnauthorized = (error: unknown) =>
  error instanceof UnauthorizedError || (error instanceof SdkHttpError && error.status === 401)

const reasonOf = (error: unknown) => (error instanceof Error ? cut(error.message, 2_000) : 'erreur inconnue')

export const oneLine = (text: string, max: number) => {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim()
  return line.length <= max ? line : `${line.slice(0, max - 1).toWellFormed()}…`
}

function cut(text: string, max = MAX_ANSWER) {
  if (text.length <= max) return text
  return `${text.slice(0, max).toWellFormed()}\n\n[Réponse coupée par Regissia : ${text.length} caractères au total. Demande moins à la fois.]`
}

/** Seul le texte est transmis à l'IA. Le reste est remplacé par une mention. */
function textOf({ content, structuredContent }: CallToolResult): string {
  const parts = content.map((part) => {
    if (part.type === 'text') return part.text
    if (part.type === 'resource' && 'text' in part.resource) return part.resource.text
    if (part.type === 'resource_link') return `[Lien non suivi : ${part.name}]`
    return part.type === 'image' ? '[Image non transmise]' : part.type === 'audio' ? '[Son non transmis]' : '[Fichier non transmis]'
  })
  return parts.length === 0 && structuredContent ? JSON.stringify(structuredContent) : parts.join('\n\n')
}
