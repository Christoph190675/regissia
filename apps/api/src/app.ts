import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'
import type pg from 'pg'
import { registerAccountRoutes } from './accounts.ts'
import { createAuth } from './auth.ts'
import { registerAssistantRoutes } from './assistant-routes.ts'
import { registerCompetenceRoutes } from './competence-routes.ts'
import { registerComponentRoutes } from './component-routes.ts'
import { createCatalog } from './components.ts'
import type { Config } from './config.ts'
import { registerConnectorRoutes } from './connector-routes.ts'
import { createDatabase } from './database.ts'
import { registerInvitationRoutes } from './invitation-routes.ts'
import { loggerOptions, type LogStream } from './logger.ts'
import type { SendEmail } from './mailer.ts'
import { loadProviders, PROVIDERS } from './providers/index.ts'
import { translate } from './providers/provider.ts'
import { createAuthorize, registerRoleRoutes } from './role-routes.ts'
import { registerRunRoutes } from './run-routes.ts'
import { createRunner } from './runs.ts'
import { createSecretBox } from './secret-box.ts'
import { createToolClient } from './tool-client.ts'
import { registerToolRoutes } from './tool-routes.ts'
import { loadTools, TOOLS } from './tools/index.ts'
import { createUploader } from './uploads.ts'
import { registerWorkspaceRoutes } from './workspace-routes.ts'

export type AppOptions = {
  pool: pg.Pool
  config: Config
  sendEmail: SendEmail
  isPasswordLeaked: (password: string) => Promise<boolean>
  /** Journal du serveur : absent par défaut, ou écrit dans le flux donné. */
  logger?: boolean | LogStream
  /** Durée minimale des réponses qui dépendent de l'existence d'un compte. */
  minimumDuration?: number
  /** Dossier du frontend compilé. Absent en développement, où Vite sert les pages. */
  webDirectory?: string
  /** Dossier d'IA supplémentaires, pour les tests. */
  extraProviders?: URL
  /** Dossier d'outils supplémentaires, pour les tests. */
  extraTools?: URL
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { config, pool } = options
  const { logger } = options
  const app = Fastify({
    logger: logger ? loggerOptions(logger === true ? undefined : logger) : false,
    // Les formulaires tiennent largement dans cette taille.
    bodyLimit: 32 * 1_024,
    // Assez long pour joindre des fichiers avec une connexion lente.
    requestTimeout: 120_000,
    // Sans serveur intermédiaire déclaré, X-Forwarded-For est ignoré car falsifiable.
    trustProxy: (_address, hop) => hop < config.trustedProxies,
  })

  // Une connexion inactive coupée par la base ne doit pas arrêter le serveur.
  const onPoolError = (error: Error) => app.log.error(error, 'connexion à la base perdue')
  pool.on('error', onPoolError)
  app.addHook('onClose', async () => {
    pool.off('error', onPoolError)
  })

  // À déclarer avant les routes : un groupe de routes garde celui qui existe à sa création.
  app.setErrorHandler<Error & { statusCode?: number }>((error, request, reply) => {
    const statusCode = error.statusCode ?? 500
    if (statusCode === 413) return reply.code(413).send({ status: 'too_large' })
    if (statusCode < 500) return reply.code(statusCode).send({ status: 'invalid_request' })

    // Le détail reste dans le journal du serveur, jamais dans la réponse.
    request.log.error(error, 'erreur interne')
    return reply.code(500).send({ status: 'internal_error' })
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
  const logFailure = (error: unknown) => {
    // Une erreur inconnue peut citer une clé : seules les erreurs traduites sont décrites.
    const { failure, detail } = translate(error)
    app.log.warn({ failure, ...detail }, 'échec d’un appel à une IA')
  }
  const catalog = createCatalog({
    db,
    tools: await loadTools(TOOLS, ...(options.extraTools ? [options.extraTools] : [])),
    provided: await loadProviders(PROVIDERS, ...(options.extraProviders ? [options.extraProviders] : [])),
    testUrl: config.aiTestUrl,
    onCleanupError: logFailure,
  })
  const tools = {
    db,
    secretBox: createSecretBox(config.connectorSecret),
    catalog,
    logFailure,
  }
  const services = {
    db,
    catalog: catalog.tools,
    client: createToolClient(config.aiTestUrl),
    secretBox: createSecretBox(config.connectorSecret, 'tool'),
    clients: { google: config.google },
    appUrl: config.appUrl,
    testUrl: config.aiTestUrl,
    logFailure: (tool: string, error: unknown) => {
      // Le message vient de l'application et peut citer un accès ou un contenu : seule sa nature est écrite.
      const { name, code, failure } = (error instanceof Error ? error : {}) as { name?: string; code?: unknown; failure?: string }
      app.log.warn({ tool, type: name, code, failure }, 'échec d’un appel à un outil')
    },
  }
  const runner = createRunner(tools, services, app.log)
  app.addHook('onReady', async () => {
    // Sans base, l'application démarre quand même : /api/health le signale.
    await runner.markInterrupted().catch((error: unknown) => app.log.error(error, 'travaux interrompus non signalés'))
  })
  app.addHook('onClose', () => runner.stopAll())

  await app.register(async (scope) => {
    const accountTools = registerAccountRoutes(scope, {
      auth: createAuth({ db, config, sendEmail: options.sendEmail, log: app.log }),
      db,
      config,
      sendEmail: options.sendEmail,
      isPasswordLeaked: options.isPasswordLeaked,
      minimumDuration: options.minimumDuration ?? 500,
    })
    const authorize = createAuthorize(db, accountTools.currentUser)
    registerRoleRoutes(scope, { db, authorize })
    registerWorkspaceRoutes(scope, { db, authorize, afterDelete: runner.stopDeleted })
    registerAssistantRoutes(scope, { db, catalog, authorize, afterDelete: runner.stopDeleted })
    registerCompetenceRoutes(scope, { db, authorize })
    registerComponentRoutes(scope, { db, catalog, authorize })
    registerToolRoutes(scope, { services, catalog, authorize })
    registerConnectorRoutes(scope, { tools, authorize })
    registerRunRoutes(scope, { db, catalog, authorize, runner, upload: createUploader(tools) })
    registerInvitationRoutes(scope, { db, config, authorize, ...accountTools })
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

  return app
}
