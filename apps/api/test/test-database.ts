import { readConfig } from '../src/config.ts'

/** Base séparée, recréée à chaque lancement : les tests ne touchent jamais vos données. */
export const TEST_DATABASE = 'regissia_test'

// Seule la connexion à la base dépend du PC. Le reste est fixe pour les tests.
const env = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: '3000',
  APP_URL: 'http://localhost:5173',
  AUTH_SECRET: 'cle-utilisee-seulement-par-les-tests',
  CONNECTOR_SECRET: 'autre-cle-utilisee-seulement-par-les-tests',
  AI_TEST_URL: '',
  GOOGLE_CLIENT_ID: 'client-de-test',
  GOOGLE_CLIENT_SECRET: 'cle-du-client-de-test',
  SMTP_URL: 'smtp://127.0.0.1:1025',
  MAIL_FROM: 'Regissia <bonjour@regissia.test>',
  TRUSTED_PROXIES: '0',
}

export const adminDatabaseUrl = readConfig(env).databaseUrl
export const testConfig = readConfig({ ...env, POSTGRES_DB: TEST_DATABASE })
export const testDatabaseUrl = testConfig.databaseUrl
