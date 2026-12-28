import type { FastifyInstance, FastifyReply } from 'fastify'
import { bodyLimit, idSchema, line, sendSkill } from './assistant-routes.ts'
import {
  cleanTexts,
  COMPETENCE_FIELDS,
  createCompetence,
  deleteCompetence,
  findCompetence,
  isComplete,
  listCompetences,
  readCompetence,
  updateCompetence,
  type CompetenceRefusal,
} from './competences.ts'
import type { Database } from './database.ts'
import type { Authorize } from './role-routes.ts'
import { buildCompetenceSkill, composeCompetence, type CompetenceTexts } from './skill.ts'

const text = (maxLength: number) => ({ type: 'string', maxLength, pattern: '^[\\P{Cc}\\n\\r\\t]*$' }) as const
const properties = {
  name: line(60),
  // Les IA limitent ce texte à 1 024 caractères.
  description: text(1_000),
  activity: text(20_000),
  audience: text(2_000),
  checks: text(2_000),
  limits: text(2_000),
} as const
const createSchema = { type: 'object', required: COMPETENCE_FIELDS, properties } as const
const updateSchema = { type: 'object', minProperties: 1, properties } as const

const codes: Record<'ok' | CompetenceRefusal, number> = {
  ok: 200,
  not_found: 404,
  name_taken: 409,
  missing_answer: 422,
  too_many_competences: 422,
}
const answer = (reply: FastifyReply, result: { status: 'ok' | CompetenceRefusal }) =>
  reply.code(codes[result.status]).send(result)

type ById = { Params: { id: string } }

/** Compétences de l'organisation, avec les mêmes droits que ses assistants. */
export function registerCompetenceRoutes(
  app: FastifyInstance,
  { db, authorize }: { db: Database; authorize: Authorize },
) {
  app.get('/api/competences', async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    const { organization } = actor
    return { status: 'ok', organization, competences: await listCompetences(db, organization.id) }
  })

  app.get<ById>('/api/competences/:id', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    const competence = await readCompetence(db, actor.organization.id, request.params.id)
    return competence
      ? { status: 'ok', organization: actor.organization, competence }
      : answer(reply, { status: 'not_found' })
  })

  // Ne fait que composer un texte, sans rien lire ni enregistrer.
  app.post<{ Body: CompetenceTexts }>(
    '/api/competences/preview',
    { bodyLimit, schema: { body: createSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:READ')
      if (!actor) return reply
      const texts = cleanTexts(request.body)
      if (!isComplete(texts)) return answer(reply, { status: 'missing_answer' })
      return { status: 'ok', text: composeCompetence(texts) }
    },
  )

  app.post<{ Body: CompetenceTexts }>(
    '/api/competences',
    { bodyLimit, schema: { body: createSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:CREATE')
      if (!actor) return reply
      return answer(reply, await createCompetence(db, actor.organization.id, request.body))
    },
  )

  app.patch<ById & { Body: Partial<CompetenceTexts> }>(
    '/api/competences/:id',
    { bodyLimit, schema: { params: idSchema, body: updateSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:WRITE')
      if (!actor) return reply
      return answer(reply, await updateCompetence(db, actor.organization.id, request.params.id, request.body))
    },
  )

  app.delete<ById>('/api/competences/:id', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:DELETE')
    if (!actor) return reply
    return answer(reply, await deleteCompetence(db, actor.organization.id, request.params.id))
  })

  app.get<ById>('/api/competences/:id/skill', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
    if (!actor) return reply
    const found = await findCompetence(db, actor.organization.id, request.params.id)
    return found ? sendSkill(reply, buildCompetenceSkill(found)) : answer(reply, { status: 'not_found' })
  })
}
