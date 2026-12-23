import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app.ts'
import { readConfig } from './config.ts'
import { createDatabase, createPool } from './database.ts'
import { createSmtpMailer } from './mailer.ts'
import { startDailyPurge } from './maintenance.ts'
import { isPasswordLeaked } from './password.ts'

const config = readConfig(process.env)
const pool = createPool(config.databaseUrl)
const webDirectory = fileURLToPath(new URL('../../web/dist', import.meta.url))

if (config.production && !existsSync(webDirectory)) {
  throw new Error('Frontend introuvable : lancez « npm run build » avant de démarrer.')
}

const app = await buildApp({
  pool,
  config,
  sendEmail: createSmtpMailer(config.smtpUrl, config.mailFrom),
  isPasswordLeaked,
  logger: true,
  ...(config.production ? { webDirectory } : {}),
})

const stopPurge = startDailyPurge(createDatabase(pool), (error) =>
  app.log.error(error, 'ménage quotidien interrompu'),
)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    stopPurge()
    await app.close()
    await pool.end()
    process.exit(0)
  })
}

// En local, le serveur reste invisible des autres appareils du réseau.
await app.listen({ port: config.port, host: config.production ? '0.0.0.0' : '127.0.0.1' })
