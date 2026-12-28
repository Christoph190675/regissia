import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Database } from './database.ts'
import type { Authorize } from './role-routes.ts'
import { QUESTIONS, type Answers } from './context.ts'
import {
  createWorkspace,
  deleteWorkspace,
  importFolders,
  listWorkspaces,
  previewInstructions,
  readContext,
  updateWorkspace,
  MAX_WORKSPACES,
  type Appearance,
  type ContextInput,
  type FolderInput,
  type WorkspaceResult,
} from './workspaces.ts'

// Au moins un caractère visible, et aucun caractère de contrôle.
const name = { type: 'string', maxLength: 100, pattern: '^(?=.*\\S)\\P{Cc}+$' } as const
const parentId = { type: ['string', 'null'], format: 'uuid' } as const

// Les mêmes noms sont dans apps/web/src/appearance.tsx, avec leur dessin et leur teinte.
const icons = ['folder', 'home', 'heart', 'briefcase', 'camera', 'calendar', 'chat', 'cart', 'book', 'chart', 'leaf', 'star']
const colors = ['plum', 'raspberry', 'brick', 'ochre', 'green', 'teal', 'blue', 'violet', 'slate']
const appearance = {
  description: { type: 'string', maxLength: 200, pattern: '^\\P{Cc}*$' },
  icon: { enum: icons },
  color: { enum: colors },
} as const

// Texte sur plusieurs lignes : retours à la ligne et tabulations sont permis.
const answerText = { type: 'string', maxLength: 500, pattern: '^[\\P{Cc}\\n\\r\\t]*$' } as const
const answers = {
  type: 'object',
  required: QUESTIONS,
  properties: Object.fromEntries(QUESTIONS.map((question) => [question, answerText])),
} as const
const context = {
  type: 'object',
  required: ['answers', 'instructions'],
  properties: {
    answers,
    instructions: {
      type: ['string', 'null'],
      maxLength: 20_000,
      pattern: '^(?=[^]*\\S)[\\P{Cc}\\n\\r\\t]+$',
    },
  },
} as const

const createSchema = {
  type: 'object',
  required: ['name', 'parentId', 'context'],
  properties: { name, parentId, context, ...appearance },
} as const

const updateSchema = {
  type: 'object',
  minProperties: 1,
  properties: { name, parentId, context, ...appearance },
} as const

// Un dossier contient des dossiers : le schéma se cite lui-même.
const folders = { type: 'array', maxItems: MAX_WORKSPACES, items: { $ref: '#/definitions/folder' } } as const
const importSchema = {
  type: 'object',
  required: ['folders'],
  definitions: { folder: { type: 'object', required: ['name', 'children'], properties: { name, children: folders } } },
  properties: { folders: { ...folders, minItems: 1 } },
} as const

const previewSchema = {
  type: 'object',
  required: ['parentId', 'answers'],
  properties: { parentId, answers },
} as const

// Un texte de 20 000 caractères accentués dépasse la limite habituelle des demandes.
const bodyLimit = 128 * 1_024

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
  missing_answer: 422,
}
const answer = (reply: FastifyReply, status: WorkspaceResult) => reply.code(codes[status]).send({ status })

/** Espaces de travail, partagés par toute l'organisation. Chaque action demande son propre claim. */
export function registerWorkspaceRoutes(
  app: FastifyInstance,
  { db, authorize, afterDelete }: { db: Database; authorize: Authorize; afterDelete: () => Promise<void> },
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

  app.get<{ Params: { id: string } }>(
    '/api/workspaces/:id/context',
    { schema: { params: idSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'WORKSPACE:READ')
      if (!actor) return reply
      const found = await readContext(db, actor.organization.id, request.params.id)
      return found ? { status: 'ok', context: found } : answer(reply, 'not_found')
    },
  )

  // Ne fait que composer un texte : le droit de lire les réponses des parents suffit.
  app.post<{ Body: { parentId: string | null; answers: Answers } }>(
    '/api/workspaces/instructions',
    { schema: { body: previewSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'WORKSPACE:READ')
      if (!actor) return reply
      const { parentId, answers } = request.body
      const preview = await previewInstructions(db, actor.organization.id, parentId, answers)
      return preview.status === 'ok' ? preview : answer(reply, preview.status)
    },
  )

  app.post<{ Body: { name: string; parentId: string | null; context: ContextInput } & Partial<Appearance> }>(
    '/api/workspaces',
    { bodyLimit, schema: { body: createSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'WORKSPACE:CREATE')
      if (!actor) return reply
      return answer(reply, await createWorkspace(db, actor.organization.id, request.body))
    },
  )

  app.post<{ Params: { id: string }; Body: { folders: FolderInput[] } }>(
    '/api/workspaces/:id/import',
    { bodyLimit, schema: { params: idSchema, body: importSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'WORKSPACE:CREATE')
      if (!actor) return reply
      const result = await importFolders(db, actor.organization.id, request.params.id, request.body.folders)
      return result.status === 'ok' ? result : answer(reply, result.status)
    },
  )

  app.patch<{
    Params: { id: string }
    Body: { name?: string; parentId?: string | null; context?: ContextInput } & Partial<Appearance>
  }>(
    '/api/workspaces/:id',
    { bodyLimit, schema: { params: idSchema, body: updateSchema } },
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
      const status = await deleteWorkspace(db, actor.organization.id, request.params.id, withChildren)
      if (status === 'ok') await afterDelete()
      return answer(reply, status)
    },
  )
}
