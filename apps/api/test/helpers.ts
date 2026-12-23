import type { AppOptions } from '../src/app.ts'
import type { Email } from '../src/mailer.ts'
import { createPool } from '../src/database.ts'
import { testConfig, testDatabaseUrl } from './test-database.ts'

export { testConfig }
export const productionConfig = { ...testConfig, production: true }

/** Application de test : les e-mails sont gardés en mémoire, aucun appel externe. */
export function testOptions(outbox: Email[] = []) {
  return {
    pool: createPool(testDatabaseUrl),
    config: testConfig,
    sendEmail: async (email: Email) => {
      outbox.push(email)
    },
    isPasswordLeaked: async () => false,
    minimumDuration: 0,
  } satisfies AppOptions
}
