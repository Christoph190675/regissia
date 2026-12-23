import { and, eq, ne } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import { changeRoles, claimsOf, makeSuperAdmin } from '../src/roles.ts'
import * as schema from '../src/schema.ts'
import { testConfig, testOptions } from './helpers.ts'

const options = testOptions()
const db = createDatabase(options.pool)
const password = 'une phrase assez longue'
const CLAIMS = ['CREATE', 'DELETE', 'EXPORT', 'IMPORT', 'READ', 'WRITE']
const all = (feature: string) => CLAIMS.map((claim) => `${feature}:${claim}`)
let app: FastifyInstance

let visitor = 0
const headers = (cookie = '') => ({ 'x-forwarded-for': `192.0.2.${++visitor % 250}`, cookie })
const post = (path: string, payload: object) =>
  app.inject({ method: 'POST', url: `/api/account/${path}`, payload, headers: headers() })

/** Crée un compte confirmé et connecté, avec les rôles demandés en plus de ceux par défaut. */
async function createAccount(name: string, ...roles: string[]) {
  const organizationName = `Organisation ${name}`
  const email = `${name}@example.com`
  await post('sign-up', { name, organizationName, email, password, acceptTerms: true })
  await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.email, email))
  const [row] = await db.select().from(schema.user).where(eq(schema.user.email, email))
  const id = row!.id
  if (roles.length > 0) {
    await db.insert(schema.userRole).values(roles.map((role) => ({ userId: id, role }))).onConflictDoNothing()
  }
  const response = await post('sign-in', { email, password })
  return { id, email, cookie: String(response.headers['set-cookie']).split(';')[0]! }
}
/** Place un compte dans la même organisation qu'un autre. */
async function joinTeam(member: { id: string }, leader: { id: string }) {
  const [row] = await db.select().from(schema.user).where(eq(schema.user.id, leader.id))
  await db
    .update(schema.user)
    .set({ organizationId: row!.organizationId })
    .where(eq(schema.user.id, member.id))
}
const removeRole = (id: string, role: string) =>
  db.delete(schema.userRole).where(and(eq(schema.userRole.userId, id), eq(schema.userRole.role, role)))
const emailsSeen = async (cookie: string, search = '') =>
  (await list(cookie, search)).json().accounts.map((row: { email: string }) => row.email)
const rolesIn = async (id: string) =>
  (await db.select().from(schema.userRole).where(eq(schema.userRole.userId, id)))
    .map((row) => row.role)
    .sort()
const list = (cookie: string, search = '') =>
  app.inject({ url: `/api/accounts?search=${encodeURIComponent(search)}`, headers: headers(cookie) })
const setRoles = (cookie: string, id: string, roles: unknown) =>
  app.inject({ method: 'PUT', url: `/api/accounts/${id}/roles`, payload: { roles }, headers: headers(cookie) })

beforeEach(async () => {
  for (const table of [schema.user, schema.securityEvent, schema.rateLimit, schema.emailQuota]) {
    await db.delete(table)
  }
  await db.delete(schema.organization).where(ne(schema.organization.name, 'regissia'))
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
})
afterEach(async () => {
  await db.delete(schema.role).where(eq(schema.role.name, 'ACCOUNT_READER'))
  await app.close()
})
afterAll(() => options.pool.end())

test('un nouveau compte a les trois rôles, et rien de plus', async () => {
  const camille = await createAccount('camille')
  expect(await rolesIn(camille.id)).toEqual(['ACCOUNT', 'AGENT', 'WORKSPACE'])
  const me = await app.inject({ url: '/api/account/me', headers: headers(camille.cookie) })
  expect(me.json().user.claims).toEqual([...all('ACCOUNT'), ...all('AGENT'), ...all('WORKSPACE')])
  expect(me.json().user.organization).toEqual({ id: expect.any(String), name: 'Organisation camille' })
  expect((await setRoles(camille.cookie, camille.id, ['SUPER_ADMIN'])).statusCode).toBe(403)
  expect(await rolesIn(camille.id)).toEqual(['ACCOUNT', 'AGENT', 'WORKSPACE'])
})

test('une organisation ne voit ni ne modifie les comptes d’une autre', async () => {
  const camille = await createAccount('camille')
  const lea = await createAccount('lea')
  const hugo = await createAccount('hugo')
  await joinTeam(hugo, lea)

  expect(await emailsSeen(camille.cookie)).toEqual([camille.email])
  expect(await emailsSeen(camille.cookie, 'lea')).toEqual([])
  expect((await setRoles(camille.cookie, lea.id, [])).statusCode).toBe(404)
  expect(await rolesIn(lea.id)).toEqual(['ACCOUNT', 'AGENT', 'WORKSPACE'])

  expect(await emailsSeen(lea.cookie)).toEqual([hugo.email, lea.email])
  expect((await setRoles(lea.cookie, hugo.id, ['AGENT'])).statusCode).toBe(200)
  expect(await rolesIn(hugo.id)).toEqual(['AGENT'])
})

test('SUPER_ADMIN voit et modifie les comptes de toutes les organisations', async () => {
  const admin = await createAccount('admin', 'SUPER_ADMIN')
  const lea = await createAccount('lea')
  expect(await emailsSeen(admin.cookie)).toEqual([admin.email, lea.email])
  expect((await setRoles(admin.cookie, lea.id, ['AGENT'])).statusCode).toBe(200)
})

test('refuse une personne non connectée', async () => {
  const camille = await createAccount('camille')
  expect((await list('')).statusCode).toBe(401)
  expect((await setRoles('', camille.id, [])).statusCode).toBe(401)
})

test('SUPER_ADMIN a les claims de tous les rôles, même ajoutés plus tard', async () => {
  const camille = await createAccount('camille', 'SUPER_ADMIN')
  await removeRole(camille.id, 'AGENT')
  expect(await claimsOf(db, camille.id)).toEqual([...all('ACCOUNT'), ...all('AGENT'), ...all('WORKSPACE')])

  await db.insert(schema.role).values({ name: 'ACCOUNT_READER', label: 'Essai', feature: 'FUTUR' })
  await db.insert(schema.roleClaim).values({ role: 'ACCOUNT_READER', claim: 'READ' })
  expect(await claimsOf(db, camille.id)).toContain('FUTUR:READ')
})

test('un rôle créé en base limite l’accès à ses claims', async () => {
  await db.insert(schema.role).values({ name: 'ACCOUNT_READER', label: 'Lecture', feature: 'ACCOUNT' })
  await db.insert(schema.roleClaim).values({ role: 'ACCOUNT_READER', claim: 'READ' })
  const reader = await createAccount('camille', 'ACCOUNT_READER')
  await removeRole(reader.id, 'ACCOUNT')
  const lea = await createAccount('lea')
  await joinTeam(lea, reader)

  const response = await list(reader.cookie)
  expect(response.statusCode).toBe(200)
  expect(response.json().accounts.every((row: { editable: boolean }) => !row.editable)).toBe(true)
  expect((await setRoles(reader.cookie, lea.id, [])).statusCode).toBe(403)
})

test('un rôle retiré cesse aussitôt d’agir', async () => {
  const admin = await createAccount('camille', 'SUPER_ADMIN')
  const lea = await createAccount('lea', 'ACCOUNT')
  expect((await list(lea.cookie)).statusCode).toBe(200)
  expect((await setRoles(admin.cookie, lea.id, ['AGENT'])).statusCode).toBe(200)
  expect(await rolesIn(lea.id)).toEqual(['AGENT'])
  expect((await list(lea.cookie)).statusCode).toBe(403)

  const events = await db.select().from(schema.securityEvent).where(eq(schema.securityEvent.type, 'roles_changed'))
  expect(events).toMatchObject([{ userId: lea.id, actorId: admin.id, ipAddress: null }])
})

test('ACCOUNT ne permet ni de créer ni de modifier un SUPER_ADMIN, ni de changer ses propres rôles', async () => {
  const admin = await createAccount('admin', 'SUPER_ADMIN')
  const manager = await createAccount('camille', 'ACCOUNT')
  const lea = await createAccount('lea')
  await joinTeam(manager, admin)
  await joinTeam(lea, admin)
  const before = await rolesIn(admin.id)

  expect((await setRoles(manager.cookie, lea.id, ['SUPER_ADMIN'])).statusCode).toBe(403)
  expect((await setRoles(manager.cookie, admin.id, [])).statusCode).toBe(403)
  expect((await setRoles(manager.cookie, manager.id, ['SUPER_ADMIN'])).statusCode).toBe(403)
  expect((await setRoles(admin.cookie, admin.id, [])).statusCode).toBe(403)
  expect(await rolesIn(admin.id)).toEqual(before)
  expect((await setRoles(manager.cookie, lea.id, ['ACCOUNT'])).statusCode).toBe(200)
})

test('on ne donne pas un droit que l’on n’a pas', async () => {
  const manager = await createAccount('camille', 'ACCOUNT')
  const lea = await createAccount('lea')
  await joinTeam(lea, manager)
  await removeRole(manager.id, 'AGENT')
  expect((await setRoles(manager.cookie, lea.id, ['ACCOUNT', 'WORKSPACE'])).statusCode).toBe(403)
  expect(await rolesIn(lea.id)).toEqual(['ACCOUNT', 'AGENT', 'WORKSPACE'])
})

test('deux SUPER_ADMIN ne peuvent pas se retirer ce rôle en même temps', async () => {
  const one = await createAccount('camille', 'SUPER_ADMIN')
  const two = await createAccount('lea', 'SUPER_ADMIN')
  const results = await Promise.all([changeRoles(db, one.id, two.id, []), changeRoles(db, two.id, one.id, [])])
  expect(results.sort()).toEqual(['forbidden', 'ok'])
})

test('refuse un rôle, un compte ou un site inconnu', async () => {
  const admin = await createAccount('camille', 'SUPER_ADMIN')
  const lea = await createAccount('lea')
  expect((await setRoles(admin.cookie, lea.id, ['INCONNU'])).statusCode).toBe(400)
  expect((await setRoles(admin.cookie, 'pas-un-id', [])).statusCode).toBe(400)
  expect((await setRoles(admin.cookie, '00000000-0000-7000-8000-000000000000', [])).statusCode).toBe(404)
  const foreign = await app.inject({
    method: 'PUT',
    url: `/api/accounts/${lea.id}/roles`,
    payload: { roles: [] },
    headers: { ...headers(admin.cookie), origin: 'https://ailleurs.example' },
  })
  expect(foreign.statusCode).toBe(403)
  expect(await rolesIn(lea.id)).toEqual(['ACCOUNT', 'AGENT', 'WORKSPACE'])
})

test('la recherche trouve un compte sans exposer de donnée sensible', async () => {
  const admin = await createAccount('camille', 'SUPER_ADMIN')
  const lea = await createAccount('lea')
  const { accounts } = (await list(admin.cookie, 'LEA@')).json()
  expect(accounts).toEqual([
    {
      id: lea.id,
      name: 'lea',
      email: lea.email,
      organization: { id: expect.any(String), name: 'Organisation lea' },
      roles: expect.arrayContaining(['ACCOUNT', 'AGENT', 'WORKSPACE']),
      editable: true,
    },
  ])
  expect((await list(admin.cookie, '%')).json().accounts).toEqual([])
})

test('la commande place un seul compte confirmé dans « regissia »', async () => {
  const camille = await createAccount('camille')
  await post('sign-up', { name: 'Léa', organizationName: 'Fleurs', email: 'lea@example.com', password, acceptTerms: true })
  expect(await makeSuperAdmin(db, 'inconnu@example.com')).toBe('not_found')
  expect(await makeSuperAdmin(db, 'lea@example.com')).toBe('not_found')
  expect(await makeSuperAdmin(db, ' Camille@example.com ')).toBe('ok')
  expect(await makeSuperAdmin(db, 'camille@example.com')).toBe('ok')
  expect(await rolesIn(camille.id)).toEqual(['ACCOUNT', 'AGENT', 'SUPER_ADMIN', 'WORKSPACE'])
  expect((await db.select().from(schema.organization)).map(({ name }) => name).sort()).toEqual(['Fleurs', 'regissia'])

  const hugo = await createAccount('hugo')
  expect(await makeSuperAdmin(db, hugo.email)).toBe('tenant_taken')
  expect(await rolesIn(hugo.id)).toEqual(['ACCOUNT', 'AGENT', 'WORKSPACE'])
})
