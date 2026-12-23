import { createHmac } from 'node:crypto'
import { and, eq, sql } from 'drizzle-orm'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { CLIENT_IP_HEADER, type Auth } from './auth.ts'
import type { Config } from './config.ts'
import type { Database } from './database.ts'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password.ts'
import { emailQuota, user } from './schema.ts'

export type AccountOptions = {
  auth: Auth
  db: Database
  config: Pick<Config, 'appUrl' | 'authSecret'>
  isPasswordLeaked: (password: string) => Promise<boolean>
}

const EMAILS_PER_HOUR = 5

const email = { type: 'string', format: 'email', maxLength: 254 } as const

const signUpSchema = {
  type: 'object',
  required: ['name', 'email', 'password', 'acceptTerms'],
  properties: {
    name: { type: 'string', maxLength: 80, pattern: '\\S' },
    email,
    password: { type: 'string', minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH },
    acceptTerms: { const: true },
  },
} as const

type SignUpBody = { name: string; email: string; password: string }

const resendSchema = { type: 'object', required: ['email'], properties: { email } } as const

const verifySchema = {
  type: 'object',
  required: ['token'],
  properties: { token: { type: 'string', maxLength: 2_000 } },
} as const

// Seules les actions déclarées ici sont accessibles. Les autres adresses
// de Better Auth ne sont pas exposées.
export function registerAccountRoutes(app: FastifyInstance, options: AccountOptions) {
  const { auth, db, config, isPasswordLeaked } = options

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

  /** Compte les demandes pour une adresse, qu'un compte existe ou non. */
  async function takeEmailQuota(address: string): Promise<boolean> {
    const emailHash = createHmac('sha256', config.authSecret).update(address).digest('hex')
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
    return row!.sent <= EMAILS_PER_HOUR
  }

  function toReply(request: FastifyRequest, response: Response, failure: string) {
    if (response.ok) return { code: 200, body: { status: 'ok' } }
    if (response.status === 429) return { code: 429, body: { status: 'too_many_requests' } }
    if (response.status < 500) return { code: 400, body: { status: failure } }
    request.log.error({ authStatus: response.status }, 'erreur de Better Auth')
    return { code: 500, body: { status: 'internal_error' } }
  }

  app.addHook('onRequest', async (request, reply) => {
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

      const leaked = await isPasswordLeaked(password).catch((error: unknown) => {
        // Une panne de ce service externe ne doit pas bloquer les inscriptions.
        request.log.warn(error, 'mot de passe non comparé aux fuites connues')
        return false
      })
      if (leaked) return reply.code(422).send({ status: 'password_leaked' })
      if (!(await takeEmailQuota(address))) {
        return reply.code(429).send({ status: 'too_many_requests' })
      }

      // Une inscription jamais confirmée est remplacée. Son ancien lien ne marche
      // plus, donc personne ne peut faire confirmer un compte dont il a choisi
      // le mot de passe à la place du propriétaire de l'adresse.
      await db.delete(user).where(and(eq(user.email, address), eq(user.emailVerified, false)))

      const response = await callAuth(request, '/sign-up/email', {
        name: request.body.name.trim(),
        email: address,
        password,
      })
      const { code, body } = toReply(request, response, 'invalid_request')
      return reply.code(code).send(body)
    },
  )

  app.post<{ Body: { email: string } }>(
    '/api/account/resend-verification',
    { schema: { body: resendSchema } },
    async (request, reply) => {
      const address = request.body.email.toLowerCase()
      if (!(await takeEmailQuota(address))) {
        return reply.code(429).send({ status: 'too_many_requests' })
      }
      const response = await callAuth(request, '/send-verification-email', { email: address })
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
}
