import type { FastifyInstance, FastifyReply } from 'fastify'
import {
  createAssistant,
  deleteAssistant,
  findAssistant,
  listAssistants,
  readAssistant,
  skillSourceOf,
  updateAssistant,
  type AssistantInput,
  type AssistantRefusal,
} from './assistants.ts'
import type { Catalog } from './components.ts'
import type { Database } from './database.ts'
import {
  cleanMissionAnswers,
  composeMission,
  isComplete,
  MISSION_QUESTIONS,
  type MissionAnswers,
} from './mission.ts'
import type { Authorize } from './role-routes.ts'
import { buildSkill, zipSkill } from './skill.ts'

// Une ligne avec au moins un caractère visible, sans caractère de contrôle.
const line = (maxLength: number) =>
  ({ type: 'string', maxLength, pattern: '^(?=.*\\S)\\P{Cc}+$' }) as const
const TEXT = '^[\\P{Cc}\\n\\r\\t]*$'

const answers = {
  type: 'object',
  required: MISSION_QUESTIONS,
  properties: Object.fromEntries(
    // La première réponse rejoint la description lue par les IA, dont la taille est limitée.
    MISSION_QUESTIONS.map((question) => [
      question,
      { type: 'string', maxLength: question === 'when' ? 700 : 1_000, pattern: TEXT },
    ]),
  ),
} as const
const properties = {
  name: line(60),
  description: line(200),
  connectorId: { type: ['string', 'null'], format: 'uuid' },
  answers,
  mission: {
    type: ['string', 'null'],
    maxLength: 20_000,
    pattern: '^(?=[^]*\\S)[\\P{Cc}\\n\\r\\t]+$',
  },
} as const

const createSchema = { type: 'object', required: Object.keys(properties), properties } as const
const updateSchema = {
  type: 'object',
  minProperties: 1,
  properties,
  dependencies: { answers: ['mission'], mission: ['answers'] },
} as const
const missionSchema = { type: 'object', required: ['answers'], properties: { answers } } as const

export const idSchema = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const

// Un texte de 20 000 caractères accentués dépasse la limite habituelle des demandes.
const bodyLimit = 128 * 1_024

const codes: Record<'ok' | AssistantRefusal, number> = {
  ok: 200,
  not_found: 404,
  name_taken: 409,
  missing_answer: 422,
  too_many_assistants: 422,
}
const answer = (reply: FastifyReply, result: { status: 'ok' | AssistantRefusal }) =>
  reply.code(codes[result.status]).send(result)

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
    const assistant = await readAssistant(db, catalog, actor.organization.id, request.params.id)
    return assistant
      ? { status: 'ok', organization: actor.organization, assistant }
      : answer(reply, { status: 'not_found' })
  })

  // Ne fait que composer un texte, sans rien lire ni enregistrer.
  app.post<{ Body: { answers: MissionAnswers } }>(
    '/api/assistants/mission',
    { schema: { body: missionSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:READ')
      if (!actor) return reply
      const answers = cleanMissionAnswers(request.body.answers)
      if (!isComplete(answers)) return answer(reply, { status: 'missing_answer' })
      return { status: 'ok', mission: composeMission(answers) }
    },
  )

  app.post<ById & { Body: AssistantInput }>(
    '/api/workspaces/:id/assistants',
    { bodyLimit, schema: { params: idSchema, body: createSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:CREATE')
      if (!actor) return reply
      return answer(reply, await createAssistant(db, actor.organization.id, request.params.id, request.body))
    },
  )

  app.patch<ById & { Body: Partial<AssistantInput> }>(
    '/api/assistants/:id',
    { bodyLimit, schema: { params: idSchema, body: updateSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:WRITE')
      if (!actor) return reply
      return answer(reply, await updateAssistant(db, actor.organization.id, request.params.id, request.body))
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
    const found = await findAssistant(db, actor.organization.id, request.params.id)
    if (!found) return answer(reply, { status: 'not_found' })
    const skill = buildSkill(skillSourceOf(found.row, found.context.instructions))
    return reply
      .type('application/zip')
      .header('content-disposition', `attachment; filename="${skill.name}.zip"`)
      .send(zipSkill(skill))
  })
}
