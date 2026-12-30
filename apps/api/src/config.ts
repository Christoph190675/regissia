export type Config = {
  production: boolean
  port: number
  databaseUrl: string
  /** Adresse publique de l'application, sans barre finale. */
  appUrl: string
  authSecret: string
  /** Chiffre les clés d'API des connecteurs et les accès aux outils. Le changer les rend illisibles. */
  connectorSecret: string
  /** Fausses IA et applications locales, pour les tests seulement. */
  aiTestUrl?: string
  /** Inscription de Regissia chez Google. Absente, les outils Google ne peuvent pas être activés. */
  google?: { clientId: string; clientSecret: string }
  smtpUrl: string
  mailFrom: string
  /** Nombre de serveurs intermédiaires de confiance devant l'application. */
  trustedProxies: number
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const production = env.NODE_ENV === 'production'

  // Aucune valeur n'est écrite ici : en local, elles viennent du fichier .env.
  function read(name: string): string {
    const value = env[name]
    if (value) return value
    throw new Error(`${name} est absent. En local, copiez .env.example en .env et complétez-le.`)
  }

  function readInteger(name: string, min: number, max: number): number {
    const value = Number(read(name))
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`${name} doit être un nombre entre ${min} et ${max}.`)
    }
    return value
  }

  const databaseUrl = new URL('postgres://localhost')
  databaseUrl.hostname = read('POSTGRES_HOST')
  databaseUrl.port = String(readInteger('POSTGRES_PORT', 1, 65535))
  databaseUrl.username = encodeURIComponent(read('POSTGRES_USER'))
  databaseUrl.password = encodeURIComponent(read('POSTGRES_PASSWORD'))
  databaseUrl.pathname = `/${encodeURIComponent(read('POSTGRES_DB'))}`

  const appUrl = new URL(read('APP_URL'))
  const authSecret = read('AUTH_SECRET')

  if (production && appUrl.protocol !== 'https:') {
    throw new Error('APP_URL doit commencer par https:// en production.')
  }
  if (authSecret.length < 32) {
    throw new Error('AUTH_SECRET doit être une clé aléatoire d’au moins 32 caractères.')
  }
  const connectorSecret = read('CONNECTOR_SECRET')
  if (connectorSecret.length < 32) {
    throw new Error('CONNECTOR_SECRET doit être une clé aléatoire d’au moins 32 caractères.')
  }
  const aiTestUrl = env.AI_TEST_URL
  if (production && aiTestUrl) {
    throw new Error('AI_TEST_URL est réservé aux tests : retirez-le en production.')
  }

  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env
  if (Boolean(clientId) !== Boolean(clientSecret)) {
    throw new Error('GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET vont ensemble : complétez les deux, ou aucun.')
  }

  return {
    production,
    port: readInteger('PORT', 1, 65535),
    databaseUrl: databaseUrl.href,
    appUrl: appUrl.origin,
    authSecret,
    connectorSecret,
    ...(aiTestUrl ? { aiTestUrl } : {}),
    ...(clientId && clientSecret ? { google: { clientId, clientSecret } } : {}),
    smtpUrl: read('SMTP_URL'),
    mailFrom: read('MAIL_FROM'),
    trustedProxies: readInteger('TRUSTED_PROXIES', 0, 10),
  }
}
