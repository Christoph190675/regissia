import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import type { Email } from '../src/mailer.ts'
import * as schema from '../src/schema.ts'
import { testConfig, testOptions } from './helpers.ts'

const outbox: Email[] = []
const options = testOptions(outbox)
const db = createDatabase(options.pool)
let app: FastifyInstance

const email = 'camille@example.com'
const password = 'une phrase assez longue'
const newPassword = 'une nouvelle phrase longue'

let visitor = 0
function post(path: string, payload: object = {}, cookie = '') {
  const headers = { 'x-forwarded-for': `192.0.2.${++visitor % 250}`, ...(cookie && { cookie }) }
  return app.inject({ method: 'POST', url: `/api/account/${path}`, payload, headers })
}
const me = (cookie: string) => app.inject({ url: '/api/account/me', headers: { cookie } })
const lastToken = () => /#token=(\S+)/.exec(outbox.at(-1)!.text)?.[1] ?? ''
const signInCode = async (value: string) =>
  (await post('sign-in', { email, password: value })).statusCode
const cookieOf = (response: { headers: Record<string, unknown> }) =>
  String(response.headers['set-cookie']).split(';')[0]!

async function signUp(address = email) {
  await post('sign-up', { name: 'Camille', organizationName: 'Fleurs', email: address, password, acceptTerms: true })
}
async function signIn(address = email) {
  return cookieOf(await post('sign-in', { email: address, password }))
}

beforeEach(async () => {
  for (const table of [
    schema.user,
    schema.securityEvent,
    schema.verification,
    schema.rateLimit,
    schema.emailQuota,
    schema.signInAttempt,
  ]) {
    await db.delete(table)
  }
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
  await signUp()
  await post('verify-email', { token: lastToken() })
  outbox.length = 0
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

test('réinitialise le mot de passe une seule fois et déconnecte partout', async () => {
  const cookie = await signIn()
  await post('forgot-password', { email })
  expect(outbox[0]!.text).toContain('/nouveau-mot-de-passe#token=')
  const token = lastToken()

  expect((await post('reset-password', { token, password: newPassword })).statusCode).toBe(200)
  expect(outbox.at(-1)!.subject).toBe('Votre mot de passe a changé')
  expect((await me(cookie)).statusCode).toBe(401)
  expect(await signInCode(password)).toBe(401)
  expect(await signInCode(newPassword)).toBe(200)

  const again = await post('reset-password', { token, password })
  expect(again.statusCode).toBe(400)
  expect(again.json()).toEqual({ status: 'invalid_link' })
})

test('ne garde pas le lien en clair, et annule les autres liens après usage', async () => {
  await post('forgot-password', { email })
  const first = lastToken()
  await post('forgot-password', { email })
  const stored = JSON.stringify(await db.select().from(schema.verification))
  expect(stored).not.toContain(first)

  await post('reset-password', { token: lastToken(), password: newPassword })
  expect((await post('reset-password', { token: first, password })).statusCode).toBe(400)
})

test('refuse un lien de réinitialisation expiré', async () => {
  await post('forgot-password', { email })
  await db.update(schema.verification).set({ expiresAt: sql`now() - interval '1 second'` })
  const response = await post('reset-password', { token: lastToken(), password: newPassword })
  expect(response.statusCode).toBe(400)
  expect(await signInCode(password)).toBe(200)
})

test('ne révèle pas si un compte existe', async () => {
  const known = await post('forgot-password', { email })
  const unknown = await post('forgot-password', { email: 'inconnu@example.com' })
  expect([unknown.statusCode, unknown.body]).toEqual([known.statusCode, known.body])
  expect(outbox).toHaveLength(1)
})

test('la réinitialisation débloque la connexion', async () => {
  for (let i = 0; i < 11; i++) await post('sign-in', { email, password: 'pas le bon mot de passe' })
  expect(await signInCode(password)).toBe(429)
  await post('forgot-password', { email })
  await post('reset-password', { token: lastToken(), password: newPassword })
  expect(await signInCode(newPassword)).toBe(200)
})

test('la réinitialisation confirme aussi l’adresse', async () => {
  await db.update(schema.user).set({ emailVerified: false })
  await post('forgot-password', { email })
  await post('reset-password', { token: lastToken(), password: newPassword })
  expect(await signInCode(newPassword)).toBe(200)
})

test('change le mot de passe et déconnecte les autres appareils seulement', async () => {
  const cookie = await signIn()
  const otherDevice = await signIn()
  const response = await post('change-password', { currentPassword: password, newPassword }, cookie)
  expect(response.statusCode).toBe(200)
  expect(outbox.at(-1)!.subject).toBe('Votre mot de passe a changé')
  expect((await me(cookieOf(response))).statusCode).toBe(200)
  expect((await me(otherDevice)).statusCode).toBe(401)
  expect(await signInCode(password)).toBe(401)
  expect(await signInCode(newPassword)).toBe(200)
})

test('une session volée ne permet pas de deviner le mot de passe', async () => {
  const cookie = await signIn()
  const guess = { currentPassword: 'pas le bon mot de passe', newPassword }
  for (let i = 0; i < 10; i++) {
    const response = await post('change-password', guess, cookie)
    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({ status: 'invalid_credentials' })
  }
  expect((await post('change-password', guess, cookie)).statusCode).toBe(429)
  expect((await post('delete', { password }, cookie)).statusCode).toBe(429)
  // Le propriétaire peut toujours se connecter.
  expect(await signInCode(password)).toBe(200)
})

test('change le prénom', async () => {
  const cookie = await signIn()
  expect((await post('change-name', { name: ' Léa ' }, cookie)).statusCode).toBe(200)
  expect((await me(cookie)).json().user.name).toBe('Léa')
  expect((await post('change-name', { name: ' ' }, cookie)).statusCode).toBe(400)
})

test('supprime le compte avec le mot de passe, et seulement ce compte', async () => {
  await signUp('lea@example.com')
  const cookie = await signIn()
  expect((await post('delete', { password: 'pas le bon' }, cookie)).statusCode).toBe(403)
  expect(await db.$count(schema.user)).toBe(2)

  const response = await post('delete', { password }, cookie)
  expect(response.statusCode).toBe(200)
  expect(outbox.at(-1)).toMatchObject({ to: email, subject: 'Votre compte Regissia est supprimé' })
  expect((await db.select().from(schema.user)).map((row) => row.email)).toEqual(['lea@example.com'])
  expect((await me(cookie)).statusCode).toBe(401)
  expect(await signInCode(password)).toBe(401)
})

test.each([
  ['change-name', { name: 'Léa' }],
  ['change-password', { currentPassword: password, newPassword }],
  ['delete', { password }],
])('refuse %s sans être connecté', async (path, body) => {
  const response = await post(path, body)
  expect(response.statusCode).toBe(401)
  expect(response.json()).toEqual({ status: 'signed_out' })
})
