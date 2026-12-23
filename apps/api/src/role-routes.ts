import { and, eq, inArray, sql } from 'drizzle-orm'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Database } from './database.ts'
import { canAssign, changeRoles, claimsOf, listRoles, rolesOf, SUPER_ADMIN, type Permission } from './roles.ts'
import { listInvitations } from './invitations.ts'
import { isReservedName, organizationOf } from './organizations.ts'
import { organization, user, userRole } from './schema.ts'

export type SignedIn = { id: string; name: string; email: string }
export type CurrentUser = (request: FastifyRequest, reply: FastifyReply) => Promise<SignedIn | undefined>

export type Authorize = ReturnType<typeof createAuthorize>

const PAGE_SIZE = 50

const listSchema = {
  type: 'object',
  properties: { search: { type: 'string', maxLength: 254, default: '' } },
} as const

const idSchema = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const

const rolesSchema = {
  type: 'object',
  required: ['roles'],
  properties: {
    roles: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 100 } },
  },
} as const

/**
 * Contrôle d'un droit, à appeler au début de chaque route protégée. Les droits
 * sont relus en base à chaque demande : un rôle retiré cesse aussitôt d'agir.
 * Un claim ne vaut que dans l'organisation de la personne : filtrer les données avec
 * `tenantId`, absent seulement pour un SUPER_ADMIN, qui voit toutes les organisations.
 * Sans résultat, la réponse de refus est déjà partie.
 */
export function createAuthorize(db: Database, currentUser: CurrentUser) {
  return async (request: FastifyRequest, reply: FastifyReply, permission: Permission) => {
    const signedIn = await currentUser(request, reply)
    if (!signedIn) {
      await reply.code(401).send({ status: 'signed_out' })
      return undefined
    }
    const claims = await claimsOf(db, signedIn.id)
    if (!claims.includes(permission)) {
      await reply.code(403).send({ status: 'forbidden' })
      return undefined
    }
    const roles = await rolesOf(db, signedIn.id)
    const tenant = await organizationOf(db, signedIn.id)
    if (!tenant) throw new Error('Compte sans organisation')
    return {
      ...signedIn,
      claims,
      roles,
      organization: tenant,
      tenantId: roles.includes(SUPER_ADMIN) ? undefined : tenant.id,
    }
  }
}

/** Gestion des comptes des autres. « Mon compte » reste dans accounts.ts, ouvert à tous. */
export function registerRoleRoutes(
  app: FastifyInstance,
  { db, authorize }: { db: Database; authorize: Authorize },
) {

  app.get<{ Querystring: { search: string } }>(
    '/api/accounts',
    { schema: { querystring: listSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ACCOUNT:READ')
      if (!actor) return reply

      const search = request.query.search.trim().toLowerCase()
      const found = await db
        .select({ id: user.id, name: user.name, email: user.email, organization })
        .from(user)
        .innerJoin(organization, eq(organization.id, user.organizationId))
        .where(
          and(
            actor.tenantId ? eq(user.organizationId, actor.tenantId) : undefined,
            search
              ? sql`(strpos(${user.email}, ${search}) > 0 or strpos(lower(${user.name}), ${search}) > 0)`
              : undefined,
          ),
        )
        .orderBy(user.email)
        .limit(PAGE_SIZE + 1)
      const page = found.slice(0, PAGE_SIZE)

      const assigned = await db
        .select()
        .from(userRole)
        .where(inArray(userRole.userId, page.map(({ id }) => id)))
      const canWrite = actor.claims.includes('ACCOUNT:WRITE' satisfies Permission)
      const roles = await listRoles(db)

      return {
        status: 'ok',
        more: found.length > PAGE_SIZE,
        // « regissia » est réservée à un seul compte : on n'y ajoute personne.
        canInvite:
          actor.claims.includes('ACCOUNT:CREATE' satisfies Permission) &&
          !isReservedName(actor.organization.name),
        invitations: await listInvitations(db, actor.organization.id),
        roles: roles.map((details) => ({
          name: details.name,
          label: details.label,
          claims: details.claims,
          assignable: canWrite && canAssign(details, actor.roles, actor.claims),
        })),
        accounts: page.map((account) => {
          const names = assigned.filter(({ userId }) => userId === account.id).map((row) => row.role)
          return {
            ...account,
            roles: names,
            editable:
              canWrite &&
              account.id !== actor.id &&
              (!names.includes(SUPER_ADMIN) || actor.roles.includes(SUPER_ADMIN)),
          }
        }),
      }
    },
  )

  app.put<{ Params: { id: string }; Body: { roles: string[] } }>(
    '/api/accounts/:id/roles',
    { schema: { params: idSchema, body: rolesSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ACCOUNT:WRITE')
      if (!actor) return reply

      const result = await changeRoles(db, actor.id, request.params.id, request.body.roles)
      if (result === 'forbidden') return reply.code(403).send({ status: 'forbidden' })
      if (result === 'not_found') return reply.code(404).send({ status: 'not_found' })
      if (result === 'unknown_role') return reply.code(400).send({ status: 'invalid_request' })
      return { status: 'ok' }
    },
  )
}
