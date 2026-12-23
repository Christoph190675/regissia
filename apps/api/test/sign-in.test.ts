import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import type { Email } from '../src/mailer.ts'
import * as schema from '../src/schema.ts'
import { productionConfig, testConfig, testOptions } from './helpers.ts'

const outbox: Email[] = []
const options = testOptions(outbox)
const db = createDatabase(options.pool)
let app: FastifyInstance

const email = 'camille@example.com'
const password = 'une phrase assez longue'
const wrong = 'une autre phrase longue'

beforeEach(async () => {
  outbox.length = 0
  for (const table of [
    schema.user,
    schema.securityEvent,
    schema.rateLimit,
    schema.emailQuota,
    schema.signInAttempt,
  ]) {
    await db.delete(table)
  }
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

let visitor = 0
/** Chaque appel vient d'une nouvelle adresse IP, pour ne tester que la limite par compte. */
function post(path: string, payload: object = {}, cookie = '') {
  const headers = { 'x-forwarded-for': `192.0.2.${++visitor % 250}`, ...(cookie && { cookie }) }
  return app.inject({ method: 'POST', url: `/api/account/${path}`, payload, headers })
}
const me = (cookie = '') =>
  app.inject({ url: '/api/account/me', headers: cookie ? { cookie } : {} })

async function signUp(address = email, confirm = true) {
  await post('sign-up', { name: 'Camille', organizationName: 'Fleurs', email: address, password, acceptTerms: true })
  const token = /#token=(\S+)/.exec(outbox.at(-1)!.text)![1]
  if (confirm) await post('verify-email', { token })
}

async function signIn(address = email) {
  const response = await post('sign-in', { email: address, password })
  expect(response.statusCode).toBe(200)
  return String(response.headers['set-cookie']).split(';')[0]!
}

const eventTypes = async () =>
  (await db.select().from(schema.securityEvent).orderBy(schema.securityEvent.createdAt)).map(
    (event) => event.type,
  )

test('connecte avec le bon mot de passe et un cookie protégé', async () => {
  await signUp()
  const response = await post('sign-in', { email: 'Camille@Example.com', password })
  expect(response.statusCode).toBe(200)
  expect(response.json()).toEqual({ status: 'ok' })

  const cookie = String(response.headers['set-cookie'])
  expect(cookie).toContain('HttpOnly')
  expect(cookie).toContain('SameSite=Lax')
  expect(cookie).toContain('Max-Age=604800')
  expect(cookie).not.toContain('Domain')

  const account = await me(cookie.split(';')[0])
  expect(account.json()).toMatchObject({ status: 'ok', user: { name: 'Camille', email } })
  expect(account.headers['cache-control']).toBe('no-store')
  expect(await eventTypes()).toEqual(['sign_up', 'email_verified', 'sign_in'])
})

test('le cookie n’est envoyé qu’en HTTPS en production', async () => {
  await signUp()
  await app.close()
  const config = { ...productionConfig, appUrl: 'https://app.example.com' }
  app = await buildApp({ ...options, config })
  const response = await post('sign-in', { email, password })
  expect(String(response.headers['set-cookie'])).toMatch(/^__Secure-.*Secure/)
})

test('répond pareil pour un mauvais mot de passe et un compte inconnu', async () => {
  await signUp()
  const bad = await post('sign-in', { email, password: wrong })
  const unknown = await post('sign-in', { email: 'inconnu@example.com', password: wrong })
  expect(bad.statusCode).toBe(401)
  expect([unknown.statusCode, unknown.body]).toEqual([bad.statusCode, bad.body])
  expect(bad.headers['set-cookie']).toBeUndefined()
})

test('refuse la connexion avant confirmation, sans le dire à un inconnu', async () => {
  await signUp(email, false)
  const owner = await post('sign-in', { email, password })
  expect(owner.statusCode).toBe(403)
  expect(owner.json()).toEqual({ status: 'email_not_verified' })
  expect(owner.headers['set-cookie']).toBeUndefined()
  expect((await post('sign-in', { email, password: wrong })).statusCode).toBe(401)
})

test('bloque après dix échecs, même avec le bon mot de passe, puis débloque', async () => {
  await signUp()
  for (let i = 0; i < 10; i++) {
    expect((await post('sign-in', { email, password: wrong })).statusCode).toBe(401)
  }
  const blocked = await post('sign-in', { email, password })
  expect(blocked.statusCode).toBe(429)
  expect(blocked.json()).toEqual({ status: 'sign_in_blocked' })
  expect(await eventTypes()).toContain('sign_in_blocked')

  await db.update(schema.signInAttempt).set({ blockedUntil: sql`now() + interval '1 second'` })
  expect((await post('sign-in', { email, password })).statusCode).toBe(429)
  await db.update(schema.signInAttempt).set({ blockedUntil: sql`now()` })
  await signIn()
  expect(await db.$count(schema.signInAttempt)).toBe(0)
})

test('bloque aussi des essais lancés en même temps et un compte inconnu', async () => {
  const responses = await Promise.all(
    Array.from({ length: 15 }, () => post('sign-in', { email: 'inconnu@example.com', password: wrong })),
  )
  const codes = responses.map((response) => response.statusCode).sort()
  expect(codes).toEqual([...Array<number>(10).fill(401), ...Array<number>(5).fill(429)])
})

test('la déconnexion ferme la session côté serveur', async () => {
  await signUp()
  const cookie = await signIn()
  const otherDevice = await signIn()
  const response = await post('sign-out', {}, cookie)
  expect(response.statusCode).toBe(200)
  expect(String(response.headers['set-cookie'])).toContain('Max-Age=0')

  expect((await me(cookie)).statusCode).toBe(401)
  expect((await me(otherDevice)).statusCode).toBe(200)
  expect(await eventTypes()).toContain('sign_out')
})

test('refuse une session absente, modifiée ou expirée', async () => {
  await signUp()
  const cookie = await signIn()
  expect((await me()).statusCode).toBe(401)
  expect((await me(`${cookie.slice(0, -6)}AAAAAA`)).statusCode).toBe(401)
  await db.update(schema.session).set({ expiresAt: sql`now() - interval '1 second'` })
  expect((await me(cookie)).statusCode).toBe(401)
})

test('prolonge la session quand l’application est utilisée', async () => {
  await signUp()
  const cookie = await signIn()
  await db.update(schema.session).set({ expiresAt: sql`now() + interval '5 days'` })
  expect(String((await me(cookie)).headers['set-cookie'])).toContain('Max-Age=604800')
  const [extended] = await db.select().from(schema.session)
  expect(extended!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6.9 * 24 * 3_600_000)
})

test('chacun ne voit que son propre compte', async () => {
  await signUp()
  await signUp('lea@example.com')
  const camille = await signIn()
  const lea = await signIn('lea@example.com')
  expect((await me(camille)).json().user.email).toBe(email)
  expect((await me(lea)).json().user.email).toBe('lea@example.com')
})
