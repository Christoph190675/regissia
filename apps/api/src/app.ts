import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'
import type pg from 'pg'

export type AppOptions = {
  pool: pg.Pool
  production: boolean
  logger?: boolean
  /** Dossier du frontend compilé. Absent en développement, où Vite sert les pages. */
  webDirectory?: string
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false })

  // Une connexion inactive coupée par la base ne doit pas arrêter le serveur.
  const onPoolError = (error: Error) => app.log.error(error, 'connexion à la base perdue')
  options.pool.on('error', onPoolError)
  app.addHook('onClose', async () => {
    options.pool.off('error', onPoolError)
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
        ...(options.production ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: options.production,
  })

  app.get('/api/health', async (request, reply) => {
    reply.header('cache-control', 'no-store')
    try {
      await options.pool.query('select 1')
      return { status: 'ok' }
    } catch (error) {
      request.log.error(error, 'base de données injoignable')
      return reply.code(503).send({ status: 'database_unavailable' })
    }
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
