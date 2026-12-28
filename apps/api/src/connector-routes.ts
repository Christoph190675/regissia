import type { FastifyInstance, FastifyReply } from 'fastify'
import { idSchema } from './assistant-routes.ts'
import {
  checkConnector,
  createConnector,
  deleteConnector,
  listChoices,
  listConnectors,
  listModels,
  listModelsOf,
  updateConnector,
  type ConnectorStatus,
  type ConnectorTools,
} from './connectors.ts'
import type { Authorize } from './role-routes.ts'
import { ADMIN } from './roles.ts'

const name = { type: 'string', maxLength: 60, pattern: '^(?=.*\\S)\\P{Cc}+$' } as const
// Une clé part dans un en-tête HTTP : ni espace, ni accent. Ceux d'un copier-coller sont retirés.
const key = { type: 'string', maxLength: 500, pattern: '^\\s*[\\x21-\\x7e]+\\s*$' } as const
const model = { type: 'string', minLength: 1, maxLength: 200 } as const
const provider = { type: 'string', pattern: '^[a-z0-9:-]{1,60}$' } as const

const createSchema = {
  type: 'object',
  required: ['name', 'provider', 'key', 'model'],
  properties: { name, provider, key, model },
} as const
const updateSchema = { type: 'object', minProperties: 1, properties: { name, key, model } } as const
const modelsSchema = {
  type: 'object',
  properties: { provider, key, connectorId: { type: 'string', format: 'uuid' } },
  oneOf: [{ required: ['connectorId'] }, { required: ['provider', 'key'] }],
} as const

const codes: Record<ConnectorStatus, number> = {
  ok: 200,
  not_found: 404,
  name_taken: 409,
  unsupported: 409,
  key_to_renew: 409,
  invalid_key: 422,
  unknown_model: 422,
  unknown_provider: 422,
  too_many_connectors: 422,
  provider_unavailable: 502,
}
const answer = (reply: FastifyReply, result: { status: ConnectorStatus }) =>
  reply.code(codes[result.status]).send(result)

type ById = { Params: { id: string } }

/** Connecteurs de l'organisation. Seul un ADMIN les gère, et aucune réponse ne contient de clé. */
export function registerConnectorRoutes(
  app: FastifyInstance,
  { tools, authorize }: { tools: ConnectorTools; authorize: Authorize },
) {
  const { db } = tools

  app.get('/api/connectors', async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    const { organization } = actor
    return { status: 'ok', organization, connectors: await listConnectors(tools, organization.id) }
  })

  app.get('/api/connectors/choices', async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    return { status: 'ok', connectors: await listChoices(tools, actor.organization.id) }
  })

  app.post<{ Body: { connectorId: string } | { connectorId?: undefined; provider: string; key: string } }>(
    '/api/connectors/models',
    { schema: { body: modelsSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, ADMIN)
      if (!actor) return reply
      const { body } = request
      return answer(
        reply,
        body.connectorId === undefined
          ? await listModels(tools, actor.organization.id, body.provider, body.key.trim())
          : await listModelsOf(tools, actor.organization.id, body.connectorId),
      )
    },
  )

  app.post<{ Body: { name: string; provider: string; key: string; model: string } }>(
    '/api/connectors',
    { schema: { body: createSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, ADMIN)
      if (!actor) return reply
      const input = { ...request.body, key: request.body.key.trim() }
      return answer(reply, await createConnector(tools, actor.organization.id, input))
    },
  )

  app.patch<ById & { Body: { name?: string; key?: string; model?: string } }>(
    '/api/connectors/:id',
    { schema: { params: idSchema, body: updateSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, ADMIN)
      if (!actor) return reply
      const { key, ...change } = request.body
      return answer(
        reply,
        await updateConnector(tools, actor.organization.id, request.params.id, {
          ...change,
          ...(key !== undefined && { key: key.trim() }),
        }),
      )
    },
  )

  app.post<ById>('/api/connectors/:id/check', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    return answer(reply, await checkConnector(tools, actor.organization.id, request.params.id))
  })

  app.delete<ById>('/api/connectors/:id', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    return answer(reply, await deleteConnector(db, actor.organization.id, request.params.id))
  })
}
