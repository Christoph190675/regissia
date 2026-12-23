import { ne } from 'drizzle-orm'
import { afterAll, beforeEach, expect, test } from 'vitest'
import { createDatabase, createPool } from '../src/database.ts'
import { purgeExpired } from '../src/maintenance.ts'
import * as schema from '../src/schema.ts'
import { insertUser } from './helpers.ts'
import { testDatabaseUrl } from './test-database.ts'

const pool = createPool(testDatabaseUrl)
const db = createDatabase(pool)
const { user, session, verification, securityEvent, signInAttempt, emailQuota, rateLimit } = schema

const HOUR = 3_600_000
const DAY = 24 * HOUR
const fromNow = (duration: number) => new Date(Date.now() + duration)

beforeEach(async () => {
  for (const table of [user, verification, securityEvent, signInAttempt, emailQuota, rateLimit]) {
    await db.delete(table)
  }
  await db.delete(schema.organization).where(ne(schema.organization.name, 'regissia'))
})
afterAll(() => pool.end())

test('le ménage efface ce qui a expiré et garde le reste', async () => {
  const { id: userId, organizationId } = await insertUser(db, 'c@example.com')
  await db.insert(schema.organization).values([
    // Identifiant uuidv7 daté de 2020, sans aucun compte.
    { id: '016f5e66-e800-7000-8000-000000000000', name: 'abandonnée' },
    { name: 'inscription en cours' },
  ])
  await db.insert(session).values([
    { userId, token: 'ancien', expiresAt: fromNow(-1_000) },
    { userId, token: 'actuel', expiresAt: fromNow(HOUR) },
  ])
  await db.insert(verification).values([
    { identifier: 'ancien', value: userId, expiresAt: fromNow(-1_000) },
    { identifier: 'actuel', value: userId, expiresAt: fromNow(HOUR) },
  ])
  await db.insert(schema.invitation).values([
    { organizationId, email: 'a@example.com', tokenHash: 'ancien', expiresAt: fromNow(-1_000) },
    { organizationId, email: 'b@example.com', tokenHash: 'actuel', expiresAt: fromNow(HOUR) },
  ])
  await db.insert(securityEvent).values([
    { userId, type: 'ancien', createdAt: fromNow(-190 * DAY) },
    { userId, type: 'actuel', createdAt: fromNow(-170 * DAY) },
  ])
  await db.insert(signInAttempt).values([
    { emailHash: 'ancien', windowStart: fromNow(-2 * DAY) },
    { emailHash: 'actuel', windowStart: fromNow(-HOUR), blockedUntil: fromNow(HOUR) },
  ])
  await db.insert(emailQuota).values([
    { emailHash: 'ancien', sent: 5, windowStart: fromNow(-2 * DAY) },
    { emailHash: 'actuel', sent: 5, windowStart: new Date() },
  ])
  await db.insert(rateLimit).values([
    { key: 'ancien', count: 1, lastRequest: Date.now() - 2 * DAY },
    { key: 'actuel', count: 1, lastRequest: Date.now() },
  ])

  await purgeExpired(db)

  const remaining = [
    ...(await db.select({ name: session.token }).from(session)),
    ...(await db.select({ name: verification.identifier }).from(verification)),
    ...(await db.select({ name: securityEvent.type }).from(securityEvent)),
    ...(await db.select({ name: signInAttempt.emailHash }).from(signInAttempt)),
    ...(await db.select({ name: emailQuota.emailHash }).from(emailQuota)),
    ...(await db.select({ name: rateLimit.key }).from(rateLimit)),
    ...(await db.select({ name: schema.invitation.tokenHash }).from(schema.invitation)),
  ]
  expect(remaining.map(({ name }) => name)).toEqual(Array(7).fill('actuel'))
  expect(await db.$count(user)).toBe(1)
  const organizations = await db.select().from(schema.organization)
  expect(organizations.map(({ name }) => name).sort()).toEqual(['Fleurs', 'inscription en cours', 'regissia'])
})
