import type { FastifyInstance, FastifyReply } from 'fastify'
import {
  createAssistant,
  deleteAssistant,
  findAssistant,
  listAssistants,
  MAX_COMPETENCES,
  MAX_TOOLS,
  readAssistant,
  updateAssistant,
  type AssistantInput,
  type AssistantRefusal,
} from './assistants.ts'
import type { Catalog } from './components.ts'
import type { Database } from './database.ts'
import type { Authorize } from './role-routes.ts'
import { buildAssistantSkill, zipSkill, type Skill } from './skill.ts'

// Une ligne avec au moins un caractère visible, sans caractère de contrôle.
export const line = (maxLength: number) =>
  ({ type: 'string', maxLength, pattern: '^(?=.*\\S)\\P{Cc}+$' }) as const
const properties = {
  name: line(60),
  description: line(200),
  connectorId: { type: ['string', 'null'], format: 'uuid' },
  competenceIds: {
    type: 'array',
    maxItems: MAX_COMPETENCES,
    uniqueItems: true,
    items: { type: 'string', format: 'uuid' },
  },
} as const
const tools = {
  type: 'array',
  maxItems: MAX_TOOLS,
  items: {
    type: 'object',
    required: ['tool', 'mode'],
    properties: { tool: { type: 'string', pattern: '^[a-z0-9-]{1,40}$' }, mode: { enum: ['read', 'approve'] } },
  },
} as const

const createSchema = { type: 'object', required: Object.keys(properties), properties: { ...properties, tools } } as const
const updateSchema = { type: 'object', minProperties: 1, properties: { ...properties, tools } } as const
/** Un même outil ne peut pas avoir deux réglages. */
const hasDuplicates = ({ tools = [] }: Partial<AssistantInput>) => new Set(tools.map(({ tool }) => tool)).size < tools.length

export const idSchema = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const

// Un texte de 20 000 caractères accentués dépasse la limite habituelle des demandes.
export const bodyLimit = 128 * 1_024

type Status = 'ok' | AssistantRefusal | 'no_competence' | 'invalid_request'
const codes: Record<Status, number> = {
  ok: 200,
  invalid_request: 400,
  not_found: 404,
  name_taken: 409,
  no_competence: 422,
  unknown_competence: 422,
  unknown_tool: 422,
  too_many_assistants: 422,
}
const answer = (reply: FastifyReply, result: { status: Status }) =>
  reply.code(codes[result.status]).send(result)

export const sendSkill = (reply: FastifyReply, skill: Skill) =>
  reply
    .type('application/zip')
    .header('content-disposition', `attachment; filename="${skill.name}.zip"`)
    .send(zipSkill(skill))

type ById = { Params: { id: string } }

export function registerAssistantRoutes(
  app: FastifyInstance,
  { db, catalog, authorize, afterDelete }: { db: Database; catalog: Catalog; authorize: Authorize; afterDelete: () => Promise<void> },
) {
  app.get<ById>('/api/workspaces/:id/assistants', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    const assistants = await listAssistants(db, catalog, actor.organization.id, request.params.id)
    return assistants ? { status: 'ok', assistants } : answer(reply, { status: 'not_found' })
  })

  app.get<ById>('/api/assistants/:id', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    const assistant = await readAssistant(db, catalog, actor.organization.id, request.params.id, actor.id)
    return assistant
      ? { status: 'ok', organization: actor.organization, assistant }
      : answer(reply, { status: 'not_found' })
  })

  app.post<ById & { Body: AssistantInput }>(
    '/api/workspaces/:id/assistants',
    { schema: { params: idSchema, body: createSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:CREATE')
      if (!actor) return reply
      if (hasDuplicates(request.body)) return answer(reply, { status: 'invalid_request' })
      return answer(reply, await createAssistant(db, catalog, actor.organization.id, request.params.id, request.body))
    },
  )

  app.patch<ById & { Body: Partial<AssistantInput> }>(
    '/api/assistants/:id',
    { schema: { params: idSchema, body: updateSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:WRITE')
      if (!actor) return reply
      if (hasDuplicates(request.body)) return answer(reply, { status: 'invalid_request' })
      return answer(reply, await updateAssistant(db, catalog, actor.organization.id, request.params.id, request.body))
    },
  )

  app.delete<ById>('/api/assistants/:id', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:DELETE')
    if (!actor) return reply
    const result = await deleteAssistant(db, actor.organization.id, request.params.id)
    if (result.status === 'ok') await afterDelete()
    return answer(reply, result)
  })

  app.get<ById>('/api/assistants/:id/skill', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
    if (!actor) return reply
    const found = await findAssistant(db, catalog, actor.organization.id, request.params.id)
    if (!found) return answer(reply, { status: 'not_found' })
    if (found.competences.length === 0) return answer(reply, { status: 'no_competence' })
    return sendSkill(reply, buildAssistantSkill(found.source))
  })
}
