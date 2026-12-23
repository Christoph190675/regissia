import { eq, ne, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import type { Email } from '../src/mailer.ts'
import { makeSuperAdmin } from '../src/roles.ts'
import * as schema from '../src/schema.ts'
import { testConfig, testOptions } from './helpers.ts'

const outbox: Email[] = []
const options = testOptions(outbox)
const db = createDatabase(options.pool)
const password = 'une phrase assez longue'
const invited = 'lea@example.com'
let app: FastifyInstance
let camille: { id: string; organizationId: string; email: string; cookie: string }

let visitor = 0
const headers = (cookie = '') => ({ 'x-forwarded-for': `192.0.2.${++visitor % 250}`, cookie })
const post = (path: string, payload: object, cookie = '') =>
  app.inject({ method: 'POST', url: `/api/${path}`, payload, headers: headers(cookie) })
const invite = (cookie: string, email = invited) => post('invitations', { email }, cookie)
const listing = async (cookie: string) =>
  (await app.inject({ url: '/api/accounts', headers: headers(cookie) })).json()
const lastToken = () => /#token=(\S+)/.exec(outbox.at(-1)!.text)?.[1] ?? ''
const accept = (token: string) =>
  post('account/accept-invitation', { token, name: ' Léa ', password, acceptTerms: true })
const find = async (email: string) =>
  (await db.select().from(schema.user).where(eq(schema.user.email, email)))[0]

async function signIn(email: string) {
  const response = await post('account/sign-in', { email, password })
  return String(response.headers['set-cookie']).split(';')[0]!
}
async function createAccount(email: string) {
  await post('account/sign-up', { name: 'Camille', organizationName: 'Fleurs', email, password, acceptTerms: true })
  await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.email, email))
  const { id, organizationId } = (await find(email))!
  return { id, organizationId, email, cookie: await signIn(email) }
}

beforeEach(async () => {
  for (const table of [schema.user, schema.securityEvent, schema.rateLimit, schema.emailQuota]) {
    await db.delete(table)
  }
  await db.delete(schema.organization).where(ne(schema.organization.name, 'regissia'))
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
  camille = await createAccount('camille@example.com')
  outbox.length = 0
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

test('ajoute un compte à son organisation avec WORKSPACE et AGENT', async () => {
  expect((await invite(camille.cookie, 'Lea@Example.com')).statusCode).toBe(200)
  expect(outbox).toMatchObject([{ to: invited, subject: 'Activez votre compte Regissia' }])
  expect(outbox[0]!.text).not.toContain('Fleurs')
  expect(await find(invited)).toBeUndefined()
  expect((await listing(camille.cookie)).invitations).toMatchObject([{ email: invited }])
  expect(JSON.stringify(await db.select().from(schema.invitation))).not.toContain(lastToken())

  const opened = await post('account/open-invitation', { token: lastToken() })
  expect(opened.json().invitation).toEqual({ email: invited, organization: 'Fleurs' })

  expect((await accept(lastToken())).statusCode).toBe(200)
  const lea = (await find(invited))!
  expect(lea).toMatchObject({ name: 'Léa', emailVerified: true, organizationId: camille.organizationId })
  const roles = await db.select().from(schema.userRole).where(eq(schema.userRole.userId, lea.id))
  expect(roles.map(({ role }) => role).sort()).toEqual(['AGENT', 'WORKSPACE'])

  // Le compte fonctionne avec Better Auth, mais ne gère pas les autres comptes.
  const cookie = await signIn(invited)
  expect((await app.inject({ url: '/api/account/me', headers: headers(cookie) })).statusCode).toBe(200)
  expect((await app.inject({ url: '/api/accounts', headers: headers(cookie) })).statusCode).toBe(403)
  expect((await invite(cookie, 'hugo@example.com')).statusCode).toBe(403)

  const after = await listing(camille.cookie)
  expect(after.invitations).toEqual([])
  expect(after.accounts.map((row: { email: string }) => row.email)).toEqual([camille.email, invited])
})

test('le lien ne sert qu’une fois, même ouvert deux fois en même temps', async () => {
  await invite(camille.cookie)
  const responses = await Promise.all([accept(lastToken()), accept(lastToken())])
  expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 400])
  expect((await accept(lastToken())).json()).toEqual({ status: 'invalid_link' })
})

test('refuse un lien expiré, remplacé ou annulé', async () => {
  await invite(camille.cookie)
  const first = lastToken()
  await invite(camille.cookie)
  expect((await accept(first)).statusCode).toBe(400)

  const [pending] = (await listing(camille.cookie)).invitations
  const other = await createAccount('hugo@example.com')
  const cancel = (cookie: string) =>
    app.inject({ method: 'DELETE', url: `/api/invitations/${pending.id}`, headers: headers(cookie) })
  expect((await cancel(other.cookie)).statusCode).toBe(404)
  expect((await cancel(camille.cookie)).statusCode).toBe(200)

  outbox.length = 0
  await invite(camille.cookie)
  await db.update(schema.invitation).set({ expiresAt: sql`now() - interval '1 second'` })
  expect((await accept(lastToken())).statusCode).toBe(400)
  expect(await find(invited)).toBeUndefined()
})

test('ne révèle pas qu’une adresse a déjà un compte ailleurs', async () => {
  const hugo = await createAccount('hugo@example.com')
  outbox.length = 0
  const known = await invite(camille.cookie, hugo.email)
  const unknown = await invite(camille.cookie)
  expect([known.statusCode, known.body]).toEqual([unknown.statusCode, unknown.body])
  expect((await listing(camille.cookie)).invitations).toHaveLength(2)
  expect(outbox[0]).toMatchObject({ to: hugo.email, subject: 'Vous avez déjà un compte Regissia' })
  expect(outbox[0]!.text).not.toContain('#token=')
  expect((await find(hugo.email))!.organizationId).toBe(hugo.organizationId)
})

test('un compte créé entre-temps n’est ni déplacé ni modifié', async () => {
  await invite(camille.cookie)
  const token = lastToken()
  const lea = await createAccount(invited)
  expect((await accept(token)).json()).toEqual({ status: 'account_exists' })
  expect((await find(invited))!.organizationId).toBe(lea.organizationId)
})

test('l’invitation remplace une inscription jamais confirmée', async () => {
  await post('account/sign-up', {
    name: 'Inconnu',
    organizationName: 'Autre',
    email: invited,
    password: 'le mot de passe du voleur',
    acceptTerms: true,
  })
  await invite(camille.cookie)
  expect((await accept(lastToken())).statusCode).toBe(200)
  expect((await find(invited))!.organizationId).toBe(camille.organizationId)
  expect(await signIn(invited)).toContain('session')
})

test('refuse un membre, « regissia », et une personne non connectée', async () => {
  expect((await invite(camille.cookie, camille.email)).json()).toEqual({ status: 'already_member' })
  expect((await invite('')).statusCode).toBe(401)
  await makeSuperAdmin(db, camille.email)
  expect((await invite(camille.cookie)).statusCode).toBe(403)
  expect((await listing(camille.cookie)).canInvite).toBe(false)
  expect(outbox).toEqual([])
})

test('limite le nombre d’ajouts par heure', async () => {
  for (let i = 0; i < 20; i++) {
    expect((await invite(camille.cookie, `personne${i}@example.com`)).statusCode).toBe(200)
  }
  expect((await invite(camille.cookie)).statusCode).toBe(429)
})
