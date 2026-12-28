import { setTimeout as wait } from 'node:timers/promises'
import { and, eq, sql } from 'drizzle-orm'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { CLIENT_IP_HEADER, type Auth } from './auth.ts'
import type { Config } from './config.ts'
import type { Database } from './database.ts'
import { accountDeletedEmail, passwordChangedEmail, type SendEmail } from './mailer.ts'
import { isReservedName, listOrganizations, organizationOf } from './organizations.ts'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password.ts'
import { claimsOf, isLastAdmin, rightsOf, rolesOf, SUPER_ADMIN } from './roles.ts'
import { emailQuota, user } from './schema.ts'
import { recordEvent, type SecurityEventType } from './security-event.ts'
import { clearAttempts, countAttempt, hashEmail } from './sign-in-limit.ts'

export type AccountOptions = {
  auth: Auth
  db: Database
  config: Pick<Config, 'appUrl' | 'authSecret'>
  sendEmail: SendEmail
  isPasswordLeaked: (password: string) => Promise<boolean>
  minimumDuration: number
}

const EMAILS_PER_HOUR = 5

export const email = { type: 'string', format: 'email', maxLength: 254 } as const
export const name = { type: 'string', maxLength: 80, pattern: '\\S' } as const
export const newPassword = {
  type: 'string',
  minLength: PASSWORD_MIN_LENGTH,
  maxLength: PASSWORD_MAX_LENGTH,
} as const
const currentPassword = { type: 'string', minLength: 1, maxLength: PASSWORD_MAX_LENGTH } as const
export const token = { type: 'string', minLength: 1, maxLength: 2_000 } as const

const signUpSchema = {
  type: 'object',
  required: ['name', 'organizationName', 'email', 'password', 'acceptTerms'],
  properties: {
    name,
    organizationName: { type: 'string', maxLength: 100, pattern: '\\S' },
    email,
    password: newPassword,
    acceptTerms: { const: true },
  },
} as const

type SignUpBody = { name: string; organizationName: string; email: string; password: string }

const emailSchema = { type: 'object', required: ['email'], properties: { email } } as const

const signInSchema = {
  type: 'object',
  required: ['email', 'password'],
  properties: { email, password: currentPassword },
} as const

const verifySchema = {
  type: 'object',
  required: ['token'],
  properties: { token },
} as const

const resetSchema = {
  type: 'object',
  required: ['token', 'password'],
  properties: { token, password: newPassword },
} as const

const changePasswordSchema = {
  type: 'object',
  required: ['currentPassword', 'newPassword'],
  properties: { currentPassword, newPassword },
} as const

const nameSchema = { type: 'object', required: ['name'], properties: { name } } as const

const deleteSchema = {
  type: 'object',
  required: ['password'],
  properties: { password: currentPassword },
} as const

// Seules les actions déclarées ici sont accessibles. Les autres adresses
// de Better Auth ne sont pas exposées. Renvoie les outils utiles aux autres routes.
export function registerAccountRoutes(app: FastifyInstance, options: AccountOptions) {
  const { auth, db, config } = options

  /** Appelle Better Auth avec des en-têtes que nous avons choisis, dont la vraie adresse IP. */
  function callAuth(request: FastifyRequest, path: string, body?: unknown): Promise<Response> {
    const headers = new Headers({ [CLIENT_IP_HEADER]: request.ip, origin: config.appUrl })
    for (const name of ['user-agent', 'cookie'] as const) {
      const value = request.headers[name]
      if (value) headers.set(name, value)
    }
    if (body) headers.set('content-type', 'application/json')
    return auth.handler(
      new Request(`${config.appUrl}/api/auth${path}`, {
        method: body ? 'POST' : 'GET',
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    )
  }

  async function isLeaked(request: FastifyRequest, password: string): Promise<boolean> {
    try {
      return await options.isPasswordLeaked(password)
    } catch (error) {
      // Une panne de ce service externe ne doit bloquer personne.
      request.log.warn(error, 'mot de passe non comparé aux fuites connues')
      return false
    }
  }

  function sendLater(request: FastifyRequest, message: Parameters<SendEmail>[0]) {
    options
      .sendEmail(message)
      .catch((error: unknown) => request.log.error(error, 'e-mail non envoyé'))
  }

  /** Durée minimale identique, pour ne pas trahir l'existence d'un compte. */
  async function evenly(work: Promise<Response>): Promise<Response> {
    const [response] = await Promise.all([work, wait(options.minimumDuration)])
    return response
  }

  /** Compte les demandes d'e-mail par heure pour une adresse, qu'un compte existe ou non. */
  async function takeEmailQuota(key: string, perHour = EMAILS_PER_HOUR): Promise<boolean> {
    const emailHash = hashEmail(key, config.authSecret)
    const expired = sql`${emailQuota.windowStart} < now() - interval '1 hour'`
    const [row] = await db
      .insert(emailQuota)
      .values({ emailHash, sent: 1, windowStart: new Date() })
      .onConflictDoUpdate({
        target: emailQuota.emailHash,
        set: {
          sent: sql`case when ${expired} then 1 else ${emailQuota.sent} + 1 end`,
          windowStart: sql`case when ${expired} then now() else ${emailQuota.windowStart} end`,
        },
      })
      .returning({ sent: emailQuota.sent })
    return row!.sent <= perHour
  }

  function toReply(request: FastifyRequest, response: Response, failure: string) {
    if (response.ok) return { code: 200, body: { status: 'ok' } }
    if (response.status === 429) return { code: 429, body: { status: 'too_many_requests' } }
    if (response.status < 500) return { code: 400, body: { status: failure } }
    request.log.error({ authStatus: response.status }, 'erreur de Better Auth')
    return { code: 500, body: { status: 'internal_error' } }
  }

  /** Transmet au navigateur le cookie de session créé, prolongé ou effacé par Better Auth. */
  function passCookies(response: Response, reply: FastifyReply) {
    for (const cookie of response.headers.getSetCookie()) reply.header('set-cookie', cookie)
  }

  async function currentUser(request: FastifyRequest, reply: FastifyReply) {
    const response = await callAuth(request, '/get-session')
    if (!response.ok) throw new Error(`Better Auth a répondu ${response.status}`)
    passCookies(response, reply)
    const session = (await response.json()) as { user: { id: string; name: string; email: string } } | null
    return session?.user
  }

  const log = (request: FastifyRequest, userId: string, type: SecurityEventType) =>
    recordEvent(db, userId, type, {
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    })

  app.addHook('onRequest', async (request, reply) => {
    reply.header('cache-control', 'no-store')
    // Refuse les demandes envoyées depuis un autre site.
    const { origin } = request.headers
    if (request.method !== 'GET' && origin && origin !== config.appUrl) {
      return reply.code(403).send({ status: 'forbidden_origin' })
    }
  })

  app.post<{ Body: SignUpBody }>(
    '/api/account/sign-up',
    { schema: { body: signUpSchema } },
    async (request, reply) => {
      const { password } = request.body
      const address = request.body.email.toLowerCase()
      const organizationName = request.body.organizationName.trim()

      if (isReservedName(organizationName)) {
        return reply.code(422).send({ status: 'organization_reserved' })
      }
      if (await isLeaked(request, password)) {
        return reply.code(422).send({ status: 'password_leaked' })
      }
      if (!(await takeEmailQuota(address))) {
        return reply.code(429).send({ status: 'too_many_requests' })
      }

      // Une inscription jamais confirmée est remplacée. Son ancien lien ne marche
      // plus, donc personne ne peut faire confirmer un compte dont il a choisi
      // le mot de passe à la place du propriétaire de l'adresse.
      const replaceUnverified = async () => {
        await db.delete(user).where(and(eq(user.email, address), eq(user.emailVerified, false)))
        return callAuth(request, '/sign-up/email', {
          name: request.body.name.trim(),
          organizationName,
          email: address,
          password,
        })
      }
      const response = await evenly(replaceUnverified())
      const { code, body } = toReply(request, response, 'invalid_request')
      return reply.code(code).send(body)
    },
  )

  app.post<{ Body: { email: string } }>(
    '/api/account/resend-verification',
    { schema: { body: emailSchema } },
    async (request, reply) => {
      const address = request.body.email.toLowerCase()
      if (!(await takeEmailQuota(address))) {
        return reply.code(429).send({ status: 'too_many_requests' })
      }
      const response = await evenly(callAuth(request, '/send-verification-email', { email: address }))
      const { code, body } = toReply(request, response, 'invalid_request')
      return reply.code(code).send(body)
    },
  )

  app.post<{ Body: { token: string } }>(
    '/api/account/verify-email',
    { schema: { body: verifySchema } },
    async (request, reply) => {
      const query = new URLSearchParams({ token: request.body.token })
      const response = await callAuth(request, `/verify-email?${query}`)
      const { code, body } = toReply(request, response, 'invalid_link')
      return reply.code(code).send(body)
    },
  )

  app.post<{ Body: { email: string; password: string } }>(
    '/api/account/sign-in',
    { schema: { body: signInSchema } },
    async (request, reply) => {
      const address = request.body.email.toLowerCase()
      const emailHash = hashEmail(address, config.authSecret)
      const attempt = await countAttempt(db, emailHash)
      if (attempt === 'blocked') return reply.code(429).send({ status: 'sign_in_blocked' })

      const response = await callAuth(request, '/sign-in/email', {
        email: address,
        password: request.body.password,
      })
      const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, address))

      // 403 : le mot de passe est bon, mais l'adresse n'est pas encore confirmée.
      if (response.ok || response.status === 403) await clearAttempts(db, emailHash)
      if (response.status === 403) return reply.code(403).send({ status: 'email_not_verified' })
      if (response.status === 401) {
        if (attempt === 'last' && owner) await log(request, owner.id, 'sign_in_blocked')
        return reply.code(401).send({ status: 'invalid_credentials' })
      }
      if (response.ok) {
        passCookies(response, reply)
        if (owner) await log(request, owner.id, 'sign_in')
      }
      const { code, body } = toReply(request, response, 'invalid_request')
      return reply.code(code).send(body)
    },
  )

  app.post('/api/account/sign-out', async (request, reply) => {
    const signedIn = await currentUser(request, reply)
    const response = await callAuth(request, '/sign-out', {})
    // L'effacement du cookie doit remplacer une éventuelle prolongation.
    reply.removeHeader('set-cookie')
    passCookies(response, reply)
    if (response.ok && signedIn) await log(request, signedIn.id, 'sign_out')
    const { code, body } = toReply(request, response, 'invalid_request')
    return reply.code(code).send(body)
  })

  app.get('/api/account/me', async (request, reply) => {
    const signedIn = await currentUser(request, reply)
    if (!signedIn) return reply.code(401).send({ status: 'signed_out' })
    const claims = await claimsOf(db, signedIn.id)
    const organization = await organizationOf(db, signedIn.id)
    const roles = await rightsOf(db, signedIn.id, claims)
    // Présent seulement pour un SUPER_ADMIN, qui peut passer d'une organisation à l'autre.
    const organizations = (await rolesOf(db, signedIn.id)).includes(SUPER_ADMIN)
      ? await listOrganizations(db)
      : undefined
    return {
      status: 'ok',
      user: { id: signedIn.id, name: signedIn.name, email: signedIn.email, organization, organizations, roles, claims },
    }
  })

  app.post<{ Body: { email: string } }>(
    '/api/account/forgot-password',
    { schema: { body: emailSchema } },
    async (request, reply) => {
      const address = request.body.email.toLowerCase()
      if (!(await takeEmailQuota(address))) {
        return reply.code(429).send({ status: 'too_many_requests' })
      }
      const response = await evenly(callAuth(request, '/request-password-reset', { email: address }))
      const { code, body } = toReply(request, response, 'invalid_request')
      return reply.code(code).send(body)
    },
  )

  app.post<{ Body: { token: string; password: string } }>(
    '/api/account/reset-password',
    { schema: { body: resetSchema } },
    async (request, reply) => {
      if (await isLeaked(request, request.body.password)) {
        return reply.code(422).send({ status: 'password_leaked' })
      }
      const response = await callAuth(request, '/reset-password', {
        token: request.body.token,
        newPassword: request.body.password,
      })
      const { code, body } = toReply(request, response, 'invalid_link')
      return reply.code(code).send(body)
    },
  )

  app.post<{ Body: { name: string } }>(
    '/api/account/change-name',
    { schema: { body: nameSchema } },
    async (request, reply) => {
      const response = await callAuth(request, '/update-user', { name: request.body.name.trim() })
      if (response.status === 401) return reply.code(401).send({ status: 'signed_out' })
      if (response.ok) passCookies(response, reply)
      const { code, body } = toReply(request, response, 'invalid_request')
      return reply.code(code).send(body)
    },
  )

  /**
   * Action qui redemande le mot de passe. Les essais sont comptés à part de la
   * connexion : une session volée ne permet ni de deviner, ni de bloquer l'accès.
   */
  async function confirmWithPassword(
    request: FastifyRequest,
    reply: FastifyReply,
    path: string,
    body: object,
    onSuccess: (signedIn: { id: string; email: string }) => Promise<void>,
  ) {
    const signedIn = await currentUser(request, reply)
    if (!signedIn) return reply.code(401).send({ status: 'signed_out' })

    const attemptKey = hashEmail(`compte:${signedIn.id}`, config.authSecret)
    if ((await countAttempt(db, attemptKey)) === 'blocked') {
      return reply.code(429).send({ status: 'sign_in_blocked' })
    }

    const response = await callAuth(request, path, body)
    if (response.status === 400) return reply.code(403).send({ status: 'invalid_credentials' })
    if (response.ok) {
      await clearAttempts(db, attemptKey)
      reply.removeHeader('set-cookie')
      passCookies(response, reply)
      await onSuccess(signedIn)
    }
    const result = toReply(request, response, 'invalid_request')
    return reply.code(result.code).send(result.body)
  }

  app.post<{ Body: { currentPassword: string; newPassword: string } }>(
    '/api/account/change-password',
    { schema: { body: changePasswordSchema } },
    async (request, reply) => {
      if (await isLeaked(request, request.body.newPassword)) {
        return reply.code(422).send({ status: 'password_leaked' })
      }
      const body = {
        currentPassword: request.body.currentPassword,
        newPassword: request.body.newPassword,
        revokeOtherSessions: true,
      }
      return confirmWithPassword(request, reply, '/change-password', body, async (signedIn) => {
        await log(request, signedIn.id, 'password_changed')
        sendLater(request, passwordChangedEmail(signedIn.email, config.appUrl))
      })
    },
  )

  app.post<{ Body: { password: string } }>(
    '/api/account/delete',
    { schema: { body: deleteSchema } },
    async (request, reply) => {
      const owner = await currentUser(request, reply)
      if (owner && (await isLastAdmin(db, owner.id))) {
        return reply.code(409).send({ status: 'last_admin' })
      }
      const body = { password: request.body.password }
      return confirmWithPassword(request, reply, '/delete-user', body, async (signedIn) => {
        await clearAttempts(db, hashEmail(signedIn.email, config.authSecret))
        sendLater(request, accountDeletedEmail(signedIn.email))
      })
    },
  )

  return { currentUser, isLeaked, takeEmailQuota, sendLater }
}
