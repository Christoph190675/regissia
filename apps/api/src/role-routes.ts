import { and, eq, exists, inArray, sql } from 'drizzle-orm'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Database } from './database.ts'
import { listInvitations } from './invitations.ts'
import { findOrganization, isReservedName, organizationOf } from './organizations.ts'
import {
  ADMIN,
  changeRoles,
  claimsOf,
  isAdmin,
  listRoles,
  rolesOf,
  SUPER_ADMIN,
  type Grant,
  type Permission,
} from './roles.ts'
import { organization, user, userRole, userRoleClaim } from './schema.ts'

export type SignedIn = { id: string; name: string; email: string }
export type CurrentUser = (request: FastifyRequest, reply: FastifyReply) => Promise<SignedIn | undefined>

export type Authorize = ReturnType<typeof createAuthorize>

/** À la place d'un droit : une page que toute personne connectée peut ouvrir. */
export const SIGNED_IN = 'SIGNED_IN'

const PAGE_SIZE = 50

/** Organisation choisie dans l'en-tête de l'application par un SUPER_ADMIN. */
export const ORGANIZATION_HEADER = 'x-organization-id'
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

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
    roles: {
      type: 'array',
      maxItems: 100,
      items: {
        type: 'object',
        required: ['name', 'claims'],
        properties: {
          name: { type: 'string', maxLength: 100 },
          claims: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 100 } },
        },
      },
    },
  },
} as const

/**
 * Contrôle d'un droit, à appeler au début de chaque route protégée. Les droits
 * sont relus en base à chaque demande : un rôle retiré cesse aussitôt d'agir.
 * Un claim ne vaut que dans une organisation : filtrer les données avec `organization.id`.
 * C'est celle de la personne, sauf si un SUPER_ADMIN en a choisi une autre.
 * « ADMIN » demande ce rôle, ou celui de SUPER_ADMIN, au lieu d'un claim. « SIGNED_IN » ne demande rien.
 * Sans résultat, la réponse de refus est déjà partie.
 */
export function createAuthorize(db: Database, currentUser: CurrentUser) {
  return async (request: FastifyRequest, reply: FastifyReply, permission: Permission | typeof ADMIN | typeof SIGNED_IN) => {
    const signedIn = await currentUser(request, reply)
    if (!signedIn) {
      await reply.code(401).send({ status: 'signed_out' })
      return undefined
    }
    const claims = await claimsOf(db, signedIn.id)
    const roles = await rolesOf(db, signedIn.id)
    const allowed =
      permission === SIGNED_IN || (permission === ADMIN ? isAdmin(roles) : claims.includes(permission))
    if (!allowed) {
      await reply.code(403).send({ status: 'forbidden' })
      return undefined
    }
    const own = await organizationOf(db, signedIn.id)
    if (!own) throw new Error('Compte sans organisation')
    const chosen = request.headers[ORGANIZATION_HEADER]?.toString().toLowerCase()
    if (chosen === undefined || chosen === own.id) return { ...signedIn, claims, roles, organization: own }

    if (!roles.includes(SUPER_ADMIN)) {
      await reply.code(403).send({ status: 'forbidden' })
      return undefined
    }
    const other = UUID.test(chosen) ? await findOrganization(db, chosen) : undefined
    if (!other) {
      await reply.code(404).send({ status: 'not_found' })
      return undefined
    }
    return { ...signedIn, claims, roles, organization: other }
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
            eq(user.organizationId, actor.organization.id),
            search
              ? sql`(strpos(${user.email}, ${search}) > 0 or strpos(lower(${user.name}), ${search}) > 0)`
              : undefined,
          ),
        )
        // Les comptes sans aucun droit d'abord : ils attendent souvent qu'un ADMIN s'en occupe.
        .orderBy(exists(db.select().from(userRole).where(eq(userRole.userId, user.id))), user.email)
        .limit(PAGE_SIZE + 1)
      const page = found.slice(0, PAGE_SIZE)

      const ids = page.map(({ id }) => id)
      const assigned = await db.select().from(userRole).where(inArray(userRole.userId, ids))
      const granted = await db.select().from(userRoleClaim).where(inArray(userRoleClaim.userId, ids))
      const distributes = actor.roles.includes(ADMIN) || actor.roles.includes(SUPER_ADMIN)

      return {
        status: 'ok',
        organization: actor.organization,
        more: found.length > PAGE_SIZE,
        // « Regissia » est réservée à un seul compte : on n'y ajoute personne.
        canInvite:
          actor.claims.includes('ACCOUNT:CREATE' satisfies Permission) &&
          !isReservedName(actor.organization.name),
        invitations: await listInvitations(db, actor.organization.id),
        roles: (await listRoles(db)).map(({ name, label, claims }) => ({ name, label, claims })),
        accounts: page.map((account) => {
          const names = assigned.filter(({ userId }) => userId === account.id).map((row) => row.role)
          return {
            ...account,
            // SUPER_ADMIN n'est jamais montré, même à celui qui l'a.
            roles: names
              .filter((name) => name !== SUPER_ADMIN)
              .map((name) => ({
                name,
                claims: granted
                  .filter((row) => row.userId === account.id && row.role === name)
                  .map((row) => row.claim),
              })),
            editable: distributes && account.id !== actor.id && !names.includes(SUPER_ADMIN),
          }
        }),
      }
    },
  )

  app.put<{ Params: { id: string }; Body: { roles: Grant[] } }>(
    '/api/accounts/:id/roles',
    { schema: { params: idSchema, body: rolesSchema } },
    async (request, reply) => {
      // Le rôle ADMIN est vérifié par changeRoles, dans la même transaction.
      const actor = await authorize(request, reply, 'ACCOUNT:WRITE')
      if (!actor) return reply

      const result = await changeRoles(db, actor.id, request.params.id, request.body.roles)
      if (result === 'forbidden') return reply.code(403).send({ status: 'forbidden' })
      if (result === 'not_found') return reply.code(404).send({ status: 'not_found' })
      if (result === 'last_admin') return reply.code(409).send({ status: 'last_admin' })
      if (result === 'unknown_role') return reply.code(400).send({ status: 'invalid_request' })
      return { status: 'ok' }
    },
  )
}
