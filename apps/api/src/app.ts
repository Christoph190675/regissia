import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'
import type pg from 'pg'
import { registerAccountRoutes } from './accounts.ts'
import { createAuth } from './auth.ts'
import type { Config } from './config.ts'
import { createDatabase } from './database.ts'
import type { SendEmail } from './mailer.ts'

export type AppOptions = {
  pool: pg.Pool
  config: Config
  sendEmail: SendEmail
  isPasswordLeaked: (password: string) => Promise<boolean>
  logger?: boolean
  /** Dossier du frontend compilé. Absent en développement, où Vite sert les pages. */
  webDirectory?: string
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { config, pool } = options
  const app = Fastify({
    logger: options.logger ?? false,
    // Sans serveur intermédiaire déclaré, X-Forwarded-For est ignoré car falsifiable.
    trustProxy: (_address, hop) => hop < config.trustedProxies,
  })

  // Une connexion inactive coupée par la base ne doit pas arrêter le serveur.
  const onPoolError = (error: Error) => app.log.error(error, 'connexion à la base perdue')
  pool.on('error', onPoolError)
  app.addHook('onClose', async () => {
    pool.off('error', onPoolError)
  })

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.production ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: config.production,
  })

  app.get('/api/health', async (request, reply) => {
    reply.header('cache-control', 'no-store')
    try {
      await pool.query('select 1')
      return { status: 'ok' }
    } catch (error) {
      request.log.error(error, 'base de données injoignable')
      return reply.code(503).send({ status: 'database_unavailable' })
    }
  })

  const db = createDatabase(pool)
  await app.register(async (scope) => {
    registerAccountRoutes(scope, {
      auth: createAuth({ db, config, sendEmail: options.sendEmail, log: app.log }),
      db,
      config,
      sendEmail: options.sendEmail,
      isPasswordLeaked: options.isPasswordLeaked,
    })
  })

  if (options.webDirectory) {
    await app.register(fastifyStatic, { root: options.webDirectory })
  }

  app.setNotFoundHandler((request, reply) => {
    const isPage =
      request.method === 'GET' &&
      !request.url.startsWith('/api/') &&
      (request.headers.accept ?? '').includes('text/html')

    // Le frontend gère lui-même ses adresses, y compris la page introuvable.
    if (options.webDirectory && isPage) return reply.sendFile('index.html')
    return reply.code(404).send({ status: 'not_found' })
  })

  app.setErrorHandler<Error & { statusCode?: number }>((error, request, reply) => {
    const statusCode = error.statusCode ?? 500
    if (statusCode < 500) return reply.code(statusCode).send({ status: 'invalid_request' })

    // Le détail reste dans le journal du serveur, jamais dans la réponse.
    request.log.error(error)
    return reply.code(500).send({ status: 'internal_error' })
  })

  return app
}
