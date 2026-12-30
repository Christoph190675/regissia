import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { idSchema } from './assistant-routes.ts'
import { MAX_TOOLS } from './assistants.ts'
import type { Catalog } from './components.ts'
import type { Database } from './database.ts'
import type { InputFile } from './providers/provider.ts'
import type { Authorize } from './role-routes.ts'
import { answerAction, deleteRun, findRunFile, listRecentRuns, listRuns, type Runner, type StartStatus, type ToolRefusal } from './runs.ts'
import type { createUploader, UploadStatus } from './uploads.ts'

const MAX_REQUEST = 10_000
const MAX_FILES = 5
const MAX_FILE_SIZE = 10 * 1_024 * 1_024
// Les fichiers, plus de quoi loger la demande et les séparations du formulaire.
const bodyLimit = MAX_FILES * MAX_FILE_SIZE + 256 * 1_024

const fileSchema = {
  type: 'object',
  required: ['id', 'fileId'],
  properties: { id: { type: 'string', format: 'uuid' }, fileId: { type: 'string', format: 'uuid' } },
} as const
const actionSchema = {
  type: 'object',
  required: ['id', 'actionId'],
  properties: { id: { type: 'string', format: 'uuid' }, actionId: { type: 'string', format: 'uuid' } },
} as const
const answerSchema = { type: 'object', required: ['accept'], properties: { accept: { type: 'boolean' } } } as const
const sinceSchema = {
  type: 'object',
  required: ['since'],
  properties: { since: { type: 'string', format: 'date-time' } },
} as const

type Status = UploadStatus | StartStatus | ToolRefusal['status'] | 'already_answered' | 'forbidden' | 'still_running' | 'too_large' | 'invalid_request'
const codes: Record<Status, number> = {
  ok: 200,
  invalid_request: 400,
  forbidden: 403,
  not_found: 404,
  not_needed: 409,
  not_uploaded: 409,
  unsupported: 409,
  key_to_renew: 409,
  outdated: 409,
  still_running: 409,
  already_answered: 409,
  tool_inactive: 409,
  tool_incompatible: 409,
  not_linked: 409,
  to_relink: 409,
  upload_running: 409,
  too_large: 413,
  no_competence: 422,
  no_connector: 422,
  invalid_key: 422,
  too_many_runs: 429,
  provider_unavailable: 502,
}
const answer = (reply: FastifyReply, status: Status) => reply.code(codes[status]).send({ status })

type ById = { Params: { id: string } }
type Actor = NonNullable<Awaited<ReturnType<Authorize>>>

export function registerRunRoutes(
  app: FastifyInstance,
  {
    db,
    catalog,
    authorize,
    runner,
    upload,
  }: { db: Database; catalog: Catalog; authorize: Authorize; runner: Runner; upload: ReturnType<typeof createUploader> },
) {
  app.post<ById>('/api/assistants/:id/upload', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
    if (!actor) return reply
    return answer(reply, (await upload(actor.organization.id, request.params.id)).status)
  })

  // Groupe à part : lui seul accepte un formulaire avec des fichiers.
  void app.register(async (scope) => {
    scope.addContentTypeParser('multipart/form-data', { parseAs: 'buffer' }, (_request, body, done) =>
      done(null, body),
    )
    const actors = new WeakMap<FastifyRequest['raw'], Actor>()
    scope.post<ById & { Body: Buffer }>(
      '/api/assistants/:id/runs',
      {
        bodyLimit,
        schema: { params: idSchema },
        // Avant de recevoir les fichiers : une personne sans droit ne peut pas en envoyer.
        onRequest: async (request, reply) => {
          const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
          if (!actor) return reply
          actors.set(request.raw, actor)
        },
      },
      async (request, reply) => {
        const actor = actors.get(request.raw)!
        const form = await readForm(request)
        if (typeof form === 'string') return answer(reply, form)
        const result = await runner.start(
          actor.organization.id,
          actor.id,
          request.params.id,
          form.request,
          form.files,
          form.tools,
        )
        return reply.code(result.status === 'ok' ? 202 : codes[result.status]).send(result)
      },
    )
  })

  app.get<ById>('/api/assistants/:id/runs', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    const runs = await listRuns(db, catalog, actor.organization.id, request.params.id, actor.id)
    return runs ? { status: 'ok', runs } : answer(reply, 'not_found')
  })

  app.get<ById & { Querystring: { since: string } }>(
    '/api/workspaces/:id/runs',
    { schema: { params: idSchema, querystring: sinceSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:READ')
      if (!actor) return reply
      const since = new Date(request.query.since)
      return { status: 'ok', runs: await listRecentRuns(db, actor.organization.id, request.params.id, since) }
    },
  )

  app.post<{ Params: { id: string; actionId: string }; Body: { accept: boolean } }>(
    '/api/runs/:id/actions/:actionId',
    { schema: { params: actionSchema, body: answerSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:EXPORT')
      if (!actor) return reply
      const { id, actionId } = request.params
      const owner = { organizationId: actor.organization.id, userId: actor.id }
      return answer(reply, await answerAction(db, owner, id, actionId, request.body.accept))
    },
  )

  app.get<{ Params: { id: string; fileId: string } }>(
    '/api/runs/:id/files/:fileId',
    { schema: { params: fileSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ASSISTANT:READ')
      if (!actor) return reply
      const { id, fileId } = request.params
      const file = await findRunFile(db, actor.organization.id, id, fileId)
      if (!file) return answer(reply, 'not_found')
      // Contenu écrit par une IA : toujours téléchargé, jamais ouvert dans la page.
      return reply
        .type('application/octet-stream')
        .header('content-disposition', `attachment; filename*=UTF-8''${encodeName(file.name)}`)
        .send(file.content)
    },
  )

  app.delete<ById>('/api/runs/:id', { schema: { params: idSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, 'ASSISTANT:READ')
    if (!actor) return reply
    const anyAuthor = actor.claims.includes('ASSISTANT:DELETE')
    return answer(reply, await deleteRun(db, actor.organization.id, request.params.id, actor.id, anyAuthor))
  })
}

/** Demande et fichiers joints, ou la raison du refus. */
async function readForm(
  request: FastifyRequest<{ Body: Buffer }>,
): Promise<{ request: string; files: InputFile[]; tools: string[] } | 'invalid_request' | 'too_large'> {
  if (!Buffer.isBuffer(request.body)) return 'invalid_request'
  const headers = { 'content-type': request.headers['content-type']! }
  const form = await new Response(new Uint8Array(request.body), { headers }).formData().catch(() => undefined)
  const text = form?.get('request')
  if (typeof text !== 'string' || !text.trim() || text.includes('\0') || text.length > MAX_REQUEST) {
    return 'invalid_request'
  }
  const tools = form!.getAll('tools').filter((tool) => typeof tool === 'string')
  if (tools.length > MAX_TOOLS) return 'invalid_request'
  const files = form!.getAll('files')
  if (files.length > MAX_FILES) return 'invalid_request'
  const read: InputFile[] = []
  for (const file of files) {
    if (typeof file === 'string') return 'invalid_request'
    if (file.size > MAX_FILE_SIZE) return 'too_large'
    read.push({ name: file.name, content: Buffer.from(await file.arrayBuffer()) })
  }
  return { request: text, files: read, tools }
}

// encodeURIComponent laisse passer trois caractères réservés dans cet en-tête, et refuse un demi-caractère.
const encodeName = (name: string) =>
  encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )
