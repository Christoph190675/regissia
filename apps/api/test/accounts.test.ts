import { ne } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp, type AppOptions } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import type { Email } from '../src/mailer.ts'
import { verifyPassword } from '../src/password.ts'
import * as schema from '../src/schema.ts'
import { testConfig, testOptions } from './helpers.ts'

const outbox: Email[] = []
const options = testOptions(outbox)
const db = createDatabase(options.pool)
let app: FastifyInstance

const person = {
  name: 'Camille',
  organizationName: 'Fleurs',
  email: 'camille@example.com',
  password: 'une phrase assez longue',
  acceptTerms: true,
}

async function start(overrides: Partial<AppOptions> = {}) {
  await app?.close()
  app = await buildApp({ ...options, ...overrides })
}

beforeEach(async () => {
  outbox.length = 0
  for (const table of [schema.user, schema.securityEvent, schema.rateLimit, schema.emailQuota, schema.signInAttempt]) {
    await db.delete(table)
  }
  await db.delete(schema.organization).where(ne(schema.organization.name, 'regissia'))
  await start()
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

function post(path: string, payload: object, headers: Record<string, string> = {}) {
  return app.inject({ method: 'POST', url: `/api/account/${path}`, payload, headers })
}

const tokenFrom = (email: Email | undefined) => /#token=(\S+)/.exec(email?.text ?? '')?.[1] ?? ''

test('crée un compte non confirmé et envoie le lien', async () => {
  const response = await post('sign-up', { ...person, email: 'Camille@Example.com' })
  expect(response.statusCode).toBe(200)
  expect(response.json()).toEqual({ status: 'ok' })
  expect(response.headers['set-cookie']).toBeUndefined()

  const [created] = await db.select().from(schema.user)
  expect(created).toMatchObject({
    name: 'Camille',
    email: 'camille@example.com',
    emailVerified: false,
    termsVersion: '1',
  })
  const [credentials] = await db.select().from(schema.account)
  expect(credentials!.password).toMatch(/^\$argon2id\$/)

  expect(outbox).toHaveLength(1)
  expect(outbox[0]).toMatchObject({ to: 'camille@example.com' })
  expect(outbox[0]!.text).toContain(`${testConfig.appUrl}/verifier-email#token=`)
  expect(outbox[0]!.html).not.toContain('Camille')
})

test('confirme l’adresse avec le lien reçu', async () => {
  await post('sign-up', person)
  const response = await post('verify-email', { token: tokenFrom(outbox[0]) })
  expect(response.statusCode).toBe(200)
  const [confirmed] = await db.select().from(schema.user)
  expect(confirmed!.emailVerified).toBe(true)

  const events = await db.select().from(schema.securityEvent)
  expect(events.map((event) => event.type).sort()).toEqual(['email_verified', 'sign_up'])
  expect(events.map((event) => event.ipAddress)).toEqual(['127.0.0.1', '127.0.0.1'])
})

test('refuse un lien modifié ou expiré', async () => {
  await post('sign-up', person)
  const token = tokenFrom(outbox[0])
  const [head, , signature] = token.split('.')
  const forged = Buffer.from(JSON.stringify({ email: person.email, exp: 9_999_999_999 }))
  for (const bad of ['abc', `${head}.${forged.toString('base64url')}.${signature}`]) {
    const response = await post('verify-email', { token: bad })
    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ status: 'invalid_link' })
  }

  const { signJWT } = await import('better-auth/crypto')
  const expired = await signJWT({ email: person.email }, testConfig.authSecret, -10)
  expect((await post('verify-email', { token: expired })).statusCode).toBe(400)
  expect((await db.select().from(schema.user))[0]!.emailVerified).toBe(false)
})

test('ne révèle pas qu’un compte existe, mais prévient son propriétaire', async () => {
  const first = await post('sign-up', person)
  await post('verify-email', { token: tokenFrom(outbox[0]) })
  const second = await post('sign-up', { ...person, password: 'le mot de passe du voleur' })

  expect(second.statusCode).toBe(first.statusCode)
  expect(second.body).toBe(first.body)
  expect(outbox[1]!.subject).toBe('Vous avez déjà un compte Regissia')
  const [credentials] = await db.select().from(schema.account)
  expect(await verifyPassword(person.password, credentials!.password!)).toBe(true)
})

test('un inconnu ne peut pas préparer un compte à la place du propriétaire', async () => {
  await post('sign-up', { ...person, password: 'le mot de passe du voleur' })
  await post('sign-up', person)

  expect((await post('verify-email', { token: tokenFrom(outbox[0]) })).statusCode).toBe(400)
  expect((await post('verify-email', { token: tokenFrom(outbox[1]) })).statusCode).toBe(200)
  const accounts = await db.select().from(schema.account)
  expect(accounts).toHaveLength(1)
  expect(await verifyPassword(person.password, accounts[0]!.password!)).toBe(true)
})

test.each([
  ['un mot de passe trop court', { password: 'trop court' }],
  ['un e-mail invalide', { email: 'camille' }],
  ['un prénom vide', { name: '   ' }],
  ['une organisation vide', { organizationName: '   ' }],
  ['des conditions non acceptées', { acceptTerms: false }],
])('refuse %s', async (_label, change) => {
  const response = await post('sign-up', { ...person, ...change })
  expect(response.statusCode).toBe(400)
  expect(await db.$count(schema.user)).toBe(0)
})

test.each(['regissia', ' Regissia ', 'ＲＥＧＩＳＳＩＡ'])('réserve le nom « %s »', async (organizationName) => {
  const response = await post('sign-up', { ...person, organizationName })
  expect(response.statusCode).toBe(422)
  expect(response.json()).toEqual({ status: 'organization_reserved' })
  expect(await db.$count(schema.user)).toBe(0)
})

test('chaque inscription crée sa propre organisation, même avec un nom déjà pris', async () => {
  await post('sign-up', { ...person, organizationName: ' Fleurs ' })
  // La même adresse, pas encore confirmée, recommence : l'ancienne organisation disparaît.
  await post('sign-up', person)
  await post('sign-up', { ...person, email: 'lea@example.com' })

  const organizations = await db.select().from(schema.organization)
  expect(organizations.map(({ name }) => name).sort()).toEqual(['Fleurs', 'Fleurs', 'regissia'])
  const users = await db.select().from(schema.user)
  expect(new Set(users.map((row) => row.organizationId)).size).toBe(2)
})

test('refuse un mot de passe issu d’une fuite', async () => {
  await start({ isPasswordLeaked: async () => true })
  const response = await post('sign-up', person)
  expect(response.statusCode).toBe(422)
  expect(response.json()).toEqual({ status: 'password_leaked' })
})

test('accepte l’inscription si le service des fuites est en panne', async () => {
  await start({
    isPasswordLeaked: async () => {
      throw new Error('panne')
    },
  })
  expect((await post('sign-up', person)).statusCode).toBe(200)
})

test('renvoie le lien, avec la même réponse pour une adresse inconnue', async () => {
  await post('sign-up', person)
  const known = await post('resend-verification', { email: person.email })
  const unknown = await post('resend-verification', { email: 'inconnu@example.com' })
  expect([known.statusCode, known.body]).toEqual([unknown.statusCode, unknown.body])
  expect(outbox.map((email) => email.to)).toEqual([person.email, person.email])
})

test('limite à cinq e-mails par heure vers une même adresse', async () => {
  for (let i = 0; i < 5; i++) {
    expect((await post('resend-verification', { email: 'inconnu@example.com' })).statusCode).toBe(200)
  }
  const response = await post('resend-verification', { email: 'inconnu@example.com' })
  expect(response.statusCode).toBe(429)
}, 10_000)

test('limite les inscriptions depuis un même appareil, même s’il ment sur son adresse', async () => {
  const codes: number[] = []
  for (let i = 0; i < 11; i++) {
    const response = await post(
      'sign-up',
      { ...person, email: `personne${i}@example.com` },
      { 'x-forwarded-for': `192.0.2.${i}`, 'x-client-ip': `192.0.2.${i}` },
    )
    codes.push(response.statusCode)
  }
  expect(codes).toEqual([...Array<number>(10).fill(200), 429])
}, 10_000)

test('lit la vraie adresse IP derrière le serveur de l’hébergeur', async () => {
  await start({ config: { ...testConfig, trustedProxies: 1 } })
  await post('sign-up', person, { 'x-forwarded-for': '203.0.113.66, 192.0.2.7' })
  expect((await db.select().from(schema.securityEvent))[0]!.ipAddress).toBe('192.0.2.7')
})

test('refuse une demande venue d’un autre site', async () => {
  const response = await post('sign-up', person, { origin: 'https://pirate.example' })
  expect(response.statusCode).toBe(403)
  expect(await db.$count(schema.user)).toBe(0)
})

test('n’expose pas les autres adresses de Better Auth', async () => {
  for (const url of ['/api/auth/sign-up/email', '/api/auth/sign-in/email']) {
    expect((await app.inject({ method: 'POST', url, payload: person })).statusCode).toBe(404)
  }
})
