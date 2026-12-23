export type Config = {
  production: boolean
  port: number
  databaseUrl: string
  /** Adresse publique de l'application, sans barre finale. */
  appUrl: string
  authSecret: string
  smtpUrl: string
  mailFrom: string
  /** Nombre de serveurs intermédiaires de confiance devant l'application. */
  trustedProxies: number
}

// Valeurs publiques, sans danger car limitées au développement local.
const LOCAL = {
  DATABASE_URL: 'postgres://regissia:regissia@127.0.0.1:5433/regissia',
  APP_URL: 'http://localhost:5173',
  AUTH_SECRET: 'cle-locale-publique-interdite-en-production',
  SMTP_URL: 'smtp://127.0.0.1:1025',
  MAIL_FROM: 'Regissia <bonjour@regissia.test>',
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const production = env.NODE_ENV === 'production'

  // En production, on refuse de démarrer avec les réglages de développement.
  function read(name: keyof typeof LOCAL): string {
    const value = env[name]
    if (value) return value
    if (production) throw new Error(`${name} est obligatoire en production.`)
    return LOCAL[name]
  }

  function readInteger(name: string, fallback: number, min: number, max: number): number {
    const value = Number(env[name] || fallback)
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`${name} doit être un nombre entre ${min} et ${max}.`)
    }
    return value
  }

  const databaseUrl = read('DATABASE_URL')
  const appUrl = new URL(read('APP_URL'))
  const authSecret = read('AUTH_SECRET')

  if (production && appUrl.protocol !== 'https:') {
    throw new Error('APP_URL doit commencer par https:// en production.')
  }
  if (production && (authSecret.length < 32 || authSecret === LOCAL.AUTH_SECRET)) {
    throw new Error('AUTH_SECRET doit être une clé aléatoire d’au moins 32 caractères.')
  }

  return {
    production,
    port: readInteger('PORT', 3000, 1, 65535),
    databaseUrl,
    appUrl: appUrl.origin,
    authSecret,
    smtpUrl: read('SMTP_URL'),
    mailFrom: read('MAIL_FROM'),
    trustedProxies: readInteger('TRUSTED_PROXIES', 0, 0, 10),
  }
}
