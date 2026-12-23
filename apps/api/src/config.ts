export type Config = {
  production: boolean
  port: number
  databaseUrl: string
}

const LOCAL_DATABASE_URL = 'postgres://regissia:regissia@127.0.0.1:5433/regissia'

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const production = env.NODE_ENV === 'production'

  // En production, on refuse de démarrer avec les identifiants de développement.
  if (production && !env.DATABASE_URL) {
    throw new Error('DATABASE_URL est obligatoire en production.')
  }

  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT doit être un nombre entre 1 et 65535.')
  }

  return { production, port, databaseUrl: env.DATABASE_URL ?? LOCAL_DATABASE_URL }
}
