import type { AppOptions } from '../src/app.ts'
import type { Email } from '../src/mailer.ts'
import { createPool, type Database } from '../src/database.ts'
import { createOrganization } from '../src/organizations.ts'
import { user } from '../src/schema.ts'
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

/** Ajoute directement en base un compte et son organisation. */
export async function insertUser(db: Database, email: string, name = 'Camille') {
  const organizationId = await createOrganization(db, 'Fleurs')
  const [created] = await db
    .insert(user)
    .values({ organizationId, name, email, termsVersion: '1', termsAcceptedAt: new Date() })
    .returning()
  return created!
}
