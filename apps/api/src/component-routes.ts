import { readFile } from 'node:fs/promises'
import type { FastifyInstance, FastifyReply } from 'fastify'
import {
  installComponent,
  listComponents,
  previewComponent,
  removeComponent,
  type Catalog,
} from './components.ts'
import type { Database } from './database.ts'
import type { Authorize } from './role-routes.ts'
import { ADMIN } from './roles.ts'
import { MAX_SOURCE } from './sandbox/installed.ts'

// Dans une demande, les retours à la ligne et les guillemets du fichier prennent plus de place.
const bodyLimit = 4 * MAX_SOURCE

const source = { type: 'string', minLength: 1, maxLength: MAX_SOURCE } as const
const previewSchema = { type: 'object', required: ['source'], properties: { source } } as const
const installSchema = {
  type: 'object',
  required: ['source', 'fingerprint'],
  properties: { source, fingerprint: { type: 'string', pattern: '^[0-9a-f]{64}$' } },
} as const
const slugSchema = {
  type: 'object',
  required: ['slug'],
  properties: { slug: { type: 'string', maxLength: 40, pattern: '^[a-z0-9-]+$' } },
} as const

const codes = {
  ok: 200,
  not_found: 404,
  changed: 409,
  too_large: 413,
  invalid_component: 422,
  too_many_components: 422,
}
const answer = (reply: FastifyReply, result: { status: keyof typeof codes }) =>
  reply.code(codes[result.status]).send(result)
const isTooLarge = (text: string) => Buffer.byteLength(text) > MAX_SOURCE

type BySlug = { Params: { slug: string } }

/** Composants de l'organisation. Seul un ADMIN les gère. */
export function registerComponentRoutes(
  app: FastifyInstance,
  { db, catalog, authorize }: { db: Database; catalog: Catalog; authorize: Authorize },
) {
  app.get('/api/components', async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    const { organization } = actor
    return { status: 'ok', organization, components: await listComponents(db, catalog, organization.id) }
  })

  app.get('/api/components/template', async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    return reply
      .type('text/javascript; charset=utf-8')
      .header('content-disposition', 'attachment; filename="modele-composant.js"')
      .send(await readFile(new URL('./modele-composant.js', import.meta.url)))
  })

  app.post<{ Body: { source: string } }>(
    '/api/components/preview',
    { bodyLimit, schema: { body: previewSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, ADMIN)
      if (!actor) return reply
      if (isTooLarge(request.body.source)) return answer(reply, { status: 'too_large' })
      return answer(reply, await previewComponent(db, actor.organization.id, request.body.source))
    },
  )

  app.put<BySlug & { Body: { source: string; fingerprint: string } }>(
    '/api/components/:slug',
    { bodyLimit, schema: { params: slugSchema, body: installSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, ADMIN)
      if (!actor) return reply
      if (isTooLarge(request.body.source)) return answer(reply, { status: 'too_large' })
      return answer(reply, await installComponent(db, actor.organization.id, request.params.slug, request.body))
    },
  )

  app.delete<BySlug>('/api/components/:slug', { schema: { params: slugSchema } }, async (request, reply) => {
    const actor = await authorize(request, reply, ADMIN)
    if (!actor) return reply
    return answer(reply, await removeComponent(db, actor.organization.id, request.params.slug))
  })
}
