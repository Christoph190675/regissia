import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { email, name, newPassword, token, type registerAccountRoutes } from './accounts.ts'
import type { Config } from './config.ts'
import type { Database } from './database.ts'
import { acceptInvitation, cancelInvitation, createInvitation, findInvitation } from './invitations.ts'
import { invitationEmail, invitedExistingAccountEmail } from './mailer.ts'
import { isReservedName } from './organizations.ts'
import type { Authorize } from './role-routes.ts'
import { user } from './schema.ts'
import { recordEvent } from './security-event.ts'

type Options = {
  db: Database
  config: Pick<Config, 'appUrl'>
  authorize: Authorize
} & ReturnType<typeof registerAccountRoutes>

/** Évite qu'une organisation serve à écrire en masse à des inconnus. */
const INVITATIONS_PER_HOUR = 20

const inviteSchema = { type: 'object', required: ['email'], properties: { email } } as const

const idSchema = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', format: 'uuid' } },
} as const

const openSchema = { type: 'object', required: ['token'], properties: { token } } as const

const acceptSchema = {
  type: 'object',
  required: ['token', 'name', 'password', 'acceptTerms'],
  properties: { token, name, password: newPassword, acceptTerms: { const: true } },
} as const

export function registerInvitationRoutes(app: FastifyInstance, options: Options) {
  const { db, config, authorize, isLeaked, takeEmailQuota, sendLater } = options

  app.post<{ Body: { email: string } }>(
    '/api/invitations',
    { schema: { body: inviteSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ACCOUNT:CREATE')
      if (!actor) return reply
      const { organization } = actor
      if (isReservedName(organization.name)) return reply.code(403).send({ status: 'forbidden' })

      const address = request.body.email.toLowerCase()
      const [owner] = await db
        .select({ organizationId: user.organizationId, emailVerified: user.emailVerified })
        .from(user)
        .where(eq(user.email, address))
      if (owner?.organizationId === organization.id) {
        return reply.code(409).send({ status: 'already_member' })
      }
      if (
        !(await takeEmailQuota(`organisation:${organization.id}`, INVITATIONS_PER_HOUR)) ||
        !(await takeEmailQuota(address))
      ) {
        return reply.code(429).send({ status: 'too_many_requests' })
      }

      // Même réponse et même invitation en attente si l'adresse a déjà un compte ailleurs :
      // sinon, n'importe qui saurait qui utilise Regissia. Seul l'e-mail diffère.
      const invitationToken = await createInvitation(db, organization.id, address)
      sendLater(
        request,
        owner?.emailVerified
          ? invitedExistingAccountEmail(address, config.appUrl)
          : invitationEmail(address, config.appUrl, invitationToken),
      )
      await recordEvent(db, actor.id, 'account_invited', {
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      })
      return { status: 'ok' }
    },
  )

  app.delete<{ Params: { id: string } }>(
    '/api/invitations/:id',
    { schema: { params: idSchema } },
    async (request, reply) => {
      const actor = await authorize(request, reply, 'ACCOUNT:CREATE')
      if (!actor) return reply
      const cancelled = await cancelInvitation(db, actor.organization.id, request.params.id)
      return cancelled ? { status: 'ok' } : reply.code(404).send({ status: 'not_found' })
    },
  )

  // Les deux routes suivantes sont publiques : le jeton reçu par e-mail tient lieu de droit.
  app.post<{ Body: { token: string } }>(
    '/api/account/open-invitation',
    { schema: { body: openSchema } },
    async (request, reply) => {
      const found = await findInvitation(db, request.body.token)
      if (!found) return reply.code(400).send({ status: 'invalid_link' })
      return { status: 'ok', invitation: found }
    },
  )

  app.post<{ Body: { token: string; name: string; password: string } }>(
    '/api/account/accept-invitation',
    { schema: { body: acceptSchema } },
    async (request, reply) => {
      const { token, password } = request.body
      if (!(await findInvitation(db, token))) return reply.code(400).send({ status: 'invalid_link' })
      if (await isLeaked(request, password)) return reply.code(422).send({ status: 'password_leaked' })

      const result = await acceptInvitation(
        db,
        { token, name: request.body.name.trim(), password },
        { ipAddress: request.ip, userAgent: request.headers['user-agent'] ?? null },
      )
      if (result === 'invalid_link') return reply.code(400).send({ status: result })
      if (result === 'account_exists') return reply.code(409).send({ status: result })
      return { status: 'ok' }
    },
  )
}
