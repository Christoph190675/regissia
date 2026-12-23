import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, expect, test } from 'vitest'
import { applyMigrations, createDatabase, createPool } from '../src/database.ts'
import { account, securityEvent, session, user } from '../src/schema.ts'
import { testDatabaseUrl } from './test-database.ts'

const pool = createPool(testDatabaseUrl)
const db = createDatabase(pool)

beforeEach(async () => {
  await db.delete(user)
  await db.delete(securityEvent)
})
afterAll(() => pool.end())

async function createUser(email: string) {
  const [created] = await db
    .insert(user)
    .values({ name: 'Camille', email, termsVersion: '1', termsAcceptedAt: new Date() })
    .returning()
  return created!
}

async function addActivity(userId: string) {
  await db.insert(session).values({ userId, token: `jeton-${userId}`, expiresAt: new Date() })
  await db.insert(account).values({ userId, providerId: 'credential', accountId: userId })
  await db
    .insert(securityEvent)
    .values({ userId, type: 'sign_in', ipAddress: '192.0.2.1', userAgent: 'Firefox' })
}

test('relancer les migrations ne change rien', async () => {
  await createUser('camille@example.com')
  await applyMigrations(testDatabaseUrl)
  expect(await db.$count(user)).toBe(1)
})

test('un nouveau compte n’est pas confirmé', async () => {
  expect((await createUser('camille@example.com')).emailVerified).toBe(false)
})

test('refuse deux comptes avec le même e-mail, même avec des majuscules', async () => {
  await createUser('camille@example.com')
  await expect(createUser('camille@example.com')).rejects.toMatchObject({
    cause: { constraint: 'user_email_unique' },
  })
  await expect(createUser('Camille@example.com')).rejects.toMatchObject({
    cause: { constraint: 'user_email_lowercase' },
  })
})

test('supprimer un compte efface ses données et anonymise son journal', async () => {
  const deleted = await createUser('camille@example.com')
  const kept = await createUser('lea@example.com')
  await addActivity(deleted.id)
  await addActivity(kept.id)

  await db.delete(user).where(eq(user.id, deleted.id))

  expect((await db.select().from(session)).map((row) => row.userId)).toEqual([kept.id])
  expect((await db.select().from(account)).map((row) => row.userId)).toEqual([kept.id])

  const events = await db.select().from(securityEvent).orderBy(securityEvent.createdAt)
  expect(events).toHaveLength(2)
  expect(events[0]).toMatchObject({ userId: null, ipAddress: null, userAgent: null })
  expect(events[1]).toMatchObject({ userId: kept.id, ipAddress: '192.0.2.1' })
})
