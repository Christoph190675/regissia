import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Database } from './database.ts'
import type { Authorize } from './role-routes.ts'
import {
  createWorkspace,
  deleteWorkspace,
  listWorkspaces,
  updateWorkspace,
  type WorkspaceResult,
} from './workspaces.ts'

// Au moins un caractère visible, et aucun caractère de contrôle.
const name = { type: 'string', maxLength: 100, pattern: '^(?=.*\\S)\\P{Cc}+$' } as const
const parentId = { type: ['string', 'null'], format: 'uuid' } as const

const createSchema = {
  type: 'object',
  required: ['name', 'parentId'],
  properties: { name, parentId },
} as const

const updateSchema = { type: 'object', minProperties: 1, properties: { name, parentId } } as const

const idSchema = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const

const deleteSchema = {
  type: 'object',
  properties: { withChildren: { type: 'boolean', default: false } },
} as const

const codes: Record<WorkspaceResult, number> = {
  ok: 200,
  not_found: 404,
  name_taken: 409,
  not_empty: 409,
  too_deep: 422,
  too_many_workspaces: 422,
  invalid_move: 422,
}
const answer = (reply: FastifyReply, status: WorkspaceResult) => reply.code(codes[status]).send({ status })

/** Espaces de travail, partagés par toute l'organisation. Chaque action demande son propre claim. */
export function registerWorkspaceRoutes(
  app: FastifyInstance,
  { db, authorize }: { db: Database; authorize: Authorize },
) {
  app.get('/api/workspaces', async (request, reply) => {
    const actor = await authorize(request, reply, 'WORKSPACE:READ')
    if (!actor) return reply
    return {
      status: 'ok',
      organization: actor.organization,
      workspaces: await listWorkspaces(db, actor.organization.id),
    }
  })

  app.post<{ Body: { name: string; parentId: string | null } }>(
    '/api/workspaces',
    { schema: { body: createSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'WORKSPACE:CREATE')
      if (!actor) return reply
      return answer(reply, await createWorkspace(db, actor.organization.id, request.body))
    },
  )

  app.patch<{ Params: { id: string }; Body: { name?: string; parentId?: string | null } }>(
    '/api/workspaces/:id',
    { schema: { params: idSchema, body: updateSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'WORKSPACE:WRITE')
      if (!actor) return reply
      return answer(reply, await updateWorkspace(db, actor.organization.id, request.params.id, request.body))
    },
  )

  app.delete<{ Params: { id: string }; Querystring: { withChildren: boolean } }>(
    '/api/workspaces/:id',
    { schema: { params: idSchema, querystring: deleteSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'WORKSPACE:DELETE')
      if (!actor) return reply
      const { withChildren } = request.query
      return answer(reply, await deleteWorkspace(db, actor.organization.id, request.params.id, withChildren))
    },
  )
}
