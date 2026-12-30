import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Catalog } from './components.ts'
import { activateTool, deactivateTool, listTools } from './organization-tools.ts'
import { SIGNED_IN, type Authorize } from './role-routes.ts'
import { ADMIN, isAdmin } from './roles.ts'
import {
  finishLink,
  listAccounts,
  listActions,
  removeAccount,
  startLink,
  type FinishStatus,
  type LinkAnswer,
  type ToolServices,
} from './tool-accounts.ts'

const toolSchema = {
  type: 'object',
  required: ['tool'],
  properties: { tool: { type: 'string', pattern: '^[a-z0-9-]{1,40}$' } },
} as const
const returned = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength }) as const
const finishSchema = {
  type: 'object',
  required: ['state'],
  properties: { state: returned(200), code: returned(4_000), error: returned(200), iss: returned(500) },
} as const

type Status = 'ok' | 'not_found' | 'not_configured' | 'not_linked' | 'to_relink' | FinishStatus
const codes: Record<Status, number> = {
  ok: 200,
  not_found: 404,
  not_configured: 409,
  tool_inactive: 409,
  not_linked: 409,
  to_relink: 409,
  link_expired: 410,
  access_denied: 422,
  missing_scope: 422,
  tool_unavailable: 502,
}
const answer = (reply: FastifyReply, result: { status: Status }) => reply.code(codes[result.status]).send(result)

type ByTool = { Params: { tool: string } }
type Actor = NonNullable<Awaited<ReturnType<Authorize>>>
const ownerOf = ({ id, organization }: Actor) => ({ organizationId: organization.id, userId: id })

/** Outils de l'organisation, et comptes reliés de la personne connectée. Aucune réponse ne contient d'accès. */
export function registerToolRoutes(
  app: FastifyInstance,
  { services, catalog, authorize }: { services: ToolServices; catalog: Catalog; authorize: Authorize },
) {
  app.get('/api/tools', async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    const { organization, roles } = actor
    const components = await catalog.list(organization.id)
    return { status: 'ok', organization, tools: await listTools(services, components, organization.id, isAdmin(roles)) }
  })

  app.put<ByTool>('/api/tools/:tool', { schema: { params: toolSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    return answer(reply, await activateTool(services, actor.organization.id, request.params.tool))
  })

  app.delete<ByTool>('/api/tools/:tool', { schema: { params: toolSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    return answer(reply, await deactivateTool(services.db, actor.organization.id, request.params.tool))
  })

  // Une personne sans droit de lancer voit et retire encore les comptes qu'elle avait reliés.
  app.get('/api/tool-accounts', async (request, reply) => {
    const actor = await authorize(request, reply, SIGNED_IN)
    if (!actor) return reply
    return { status: 'ok', accounts: await listAccounts(services, ownerOf(actor)) }
  })

  app.post<ByTool>('/api/tool-accounts/:tool/link', { schema: { params: toolSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
    if (!actor) return reply
    return answer(reply, await startLink(services, ownerOf(actor), request.params.tool))
  })

  app.post<{ Body: LinkAnswer }>('/api/tool-accounts/finish', { schema: { body: finishSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
    if (!actor) return reply
    return answer(reply, await finishLink(services, ownerOf(actor), request.body))
  })

  app.get<ByTool>('/api/tool-accounts/:tool/actions', { schema: { params: toolSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
    if (!actor) return reply
    return answer(reply, await listActions(services, ownerOf(actor), request.params.tool))
  })

  app.delete<ByTool>('/api/tool-accounts/:tool', { schema: { params: toolSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, SIGNED_IN)
    if (!actor) return reply
    return answer(reply, await removeAccount(services, ownerOf(actor), request.params.tool))
  })
}
