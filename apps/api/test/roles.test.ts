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
const EVERYTHING = [...all('ACCOUNT'), ...all('ASSISTANT'), ...all('WORKSPACE')]
const CREATOR = ['ACCOUNT', 'ADMIN', 'ASSISTANT', 'WORKSPACE']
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
  return { id, organizationId: row!.organizationId, email, cookie: String(response.headers['set-cookie']).split(';')[0]! }
}
/** Place un compte dans la même organisation qu'un autre. */
async function joinTeam(member: { id: string }, leader: { id: string }) {
  const [row] = await db.select().from(schema.user).where(eq(schema.user.id, leader.id))
  await db
    .update(schema.user)
    .set({ organizationId: row!.organizationId })
    .where(eq(schema.user.id, member.id))
}
const emailsSeen = async (cookie: string, search = '', organizationId?: string) =>
  (await list(cookie, search, organizationId)).json().accounts.map((row: { email: string }) => row.email)
const rolesIn = async (id: string) =>
  (await db.select().from(schema.userRole).where(eq(schema.userRole.userId, id)))
    .map((row) => row.role)
    .sort()
/** `organizationId` : organisation choisie dans l'en-tête de l'application. */
const list = (cookie: string, search = '', organizationId?: string) =>
  app.inject({
    url: `/api/accounts?search=${encodeURIComponent(search)}`,
    headers: { ...headers(cookie), ...(organizationId && { 'x-organization-id': organizationId }) },
  })
/** « ASSISTANT » donne le rôle avec tous ses claims, « ASSISTANT:READ,WRITE » avec ceux-là seulement. */
const grant = (text: string) => {
  const [name, claims] = text.split(':')
  return { name: name!, claims: claims?.split(',') ?? (name === 'ADMIN' ? [] : CLAIMS) }
}
const setRoles = (cookie: string, id: string, roles: string[]) =>
  app.inject({
    method: 'PUT',
    url: `/api/accounts/${id}/roles`,
    payload: { roles: roles.map(grant) },
    headers: headers(cookie),
  })

beforeEach(async () => {
  for (const table of [schema.user, schema.securityEvent, schema.rateLimit, schema.emailQuota]) {
    await db.delete(table)
  }
  await db.delete(schema.organization).where(ne(schema.organization.name, 'Regissia'))
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
})
afterEach(async () => {
  await db.delete(schema.role).where(eq(schema.role.name, 'ESSAI'))
  await app.close()
})
afterAll(() => options.pool.end())

test('la personne qui crée une organisation en est ADMIN', async () => {
  const camille = await createAccount('camille')
  expect(await rolesIn(camille.id)).toEqual(CREATOR)
  const me = await app.inject({ url: '/api/account/me', headers: headers(camille.cookie) })
  expect(me.json().user.claims).toEqual(EVERYTHING)
  expect(me.json().user.roles).toMatchObject([
    { name: 'ADMIN', label: 'Administrateur', claims: [] },
    { name: 'ACCOUNT', claims: CLAIMS },
    { name: 'ASSISTANT', claims: CLAIMS },
    { name: 'WORKSPACE', claims: CLAIMS },
  ])
  expect(me.json().user.organization).toEqual({ id: expect.any(String), name: 'Organisation camille' })
})

test('refuse une personne non connectée', async () => {
  const camille = await createAccount('camille')
  expect((await list('')).statusCode).toBe(401)
  expect((await setRoles('', camille.id, [])).statusCode).toBe(401)
})

test('ADMIN distribue les claims un par un, avec effet immédiat', async () => {
  const camille = await createAccount('camille')
  const lea = await createAccount('lea')
  await joinTeam(lea, camille)

  expect((await setRoles(camille.cookie, lea.id, ['ASSISTANT:READ,WRITE', 'ACCOUNT:READ'])).statusCode).toBe(200)
  expect(await claimsOf(db, lea.id)).toEqual(['ACCOUNT:READ', 'ASSISTANT:READ', 'ASSISTANT:WRITE'])
  const me = await app.inject({ url: '/api/account/me', headers: headers(lea.cookie) })
  expect(me.json().user.roles).toEqual([
    { name: 'ACCOUNT', label: 'Comptes utilisateurs', claims: ['READ'] },
    { name: 'ASSISTANT', label: 'Assistants', claims: ['READ', 'WRITE'] },
  ])
  const seen = (await list(lea.cookie)).json()
  expect(seen).toMatchObject({ canInvite: false })
  expect(seen.accounts.every((row: { editable: boolean }) => !row.editable)).toBe(true)

  // Un rôle sans claim n'est pas gardé.
  const wanted = [grant('WORKSPACE:DELETE'), { name: 'ASSISTANT', claims: [] }]
  expect(await changeRoles(db, camille.id, lea.id, wanted)).toBe('ok')
  expect(await rolesIn(lea.id)).toEqual(['WORKSPACE'])
  expect((await list(lea.cookie)).statusCode).toBe(403)

  const events = await db.select().from(schema.securityEvent).where(eq(schema.securityEvent.type, 'roles_changed'))
  expect(events[0]).toMatchObject({ userId: lea.id, actorId: camille.id, ipAddress: null })
})

test('ADMIN a tous les claims, même ajoutés plus tard, mais seulement dans son organisation', async () => {
  const camille = await createAccount('camille')
  const lea = await createAccount('lea')
  const hugo = await createAccount('hugo')
  await joinTeam(hugo, lea)
  await db.delete(schema.userRole).where(
    and(eq(schema.userRole.userId, camille.id), ne(schema.userRole.role, 'ADMIN')),
  )
  await db.insert(schema.role).values({ name: 'ESSAI', label: 'Essai', feature: 'FUTUR' })
  await db.insert(schema.roleClaim).values({ role: 'ESSAI', claim: 'READ' })
  expect(await claimsOf(db, camille.id)).toEqual([...EVERYTHING.slice(0, 12), 'FUTUR:READ', ...EVERYTHING.slice(12)])

  expect(await emailsSeen(camille.cookie)).toEqual([camille.email])
  expect(await emailsSeen(camille.cookie, 'lea')).toEqual([])
  expect((await setRoles(camille.cookie, lea.id, [])).statusCode).toBe(404)
  expect(await rolesIn(lea.id)).toEqual(CREATOR)
  expect(await emailsSeen(lea.cookie)).toEqual([hugo.email, lea.email])
})

test('ACCOUNT, même complet, ne permet pas de distribuer des droits', async () => {
  const camille = await createAccount('camille')
  const lea = await createAccount('lea')
  const hugo = await createAccount('hugo')
  await joinTeam(lea, camille)
  await joinTeam(hugo, camille)
  await setRoles(camille.cookie, lea.id, ['ACCOUNT'])
  expect((await list(lea.cookie)).statusCode).toBe(200)
  expect((await setRoles(lea.cookie, hugo.id, ['ADMIN'])).statusCode).toBe(403)
  expect((await setRoles(lea.cookie, lea.id, ['ADMIN'])).statusCode).toBe(403)
  expect(await rolesIn(hugo.id)).toEqual(CREATOR)
})

test('SUPER_ADMIN agit partout, sans jamais être montré ni attribuable', async () => {
  const root = await createAccount('admin', 'SUPER_ADMIN')
  const lea = await createAccount('lea')
  const hugo = await createAccount('hugo')
  await joinTeam(hugo, root)

  expect(await emailsSeen(root.cookie)).toEqual([root.email, hugo.email])
  expect(await emailsSeen(root.cookie, '', lea.organizationId)).toEqual([lea.email])
  const me = await app.inject({ url: '/api/account/me', headers: headers(root.cookie) })
  for (const answer of [await list(root.cookie), await list(hugo.cookie), me]) {
    expect(answer.statusCode).toBe(200)
    expect(answer.body).not.toContain('SUPER_ADMIN')
  }

  // Ni un ADMIN de la même organisation, ni un SUPER_ADMIN ne peuvent le donner ou le retirer.
  expect((await setRoles(hugo.cookie, root.id, [])).statusCode).toBe(403)
  expect((await setRoles(root.cookie, lea.id, ['SUPER_ADMIN'])).statusCode).toBe(400)
  expect(await rolesIn(root.id)).toContain('SUPER_ADMIN')
  expect(await rolesIn(lea.id)).toEqual(CREATOR)
  expect((await setRoles(root.cookie, hugo.id, ['ASSISTANT'])).statusCode).toBe(200)
})

test('seul un SUPER_ADMIN peut choisir une autre organisation', async () => {
  const root = await createAccount('admin', 'SUPER_ADMIN')
  const camille = await createAccount('camille')
  const me = async (cookie: string) =>
    (await app.inject({ url: '/api/account/me', headers: headers(cookie) })).json().user
  expect(await me(camille.cookie)).not.toHaveProperty('organizations')
  expect((await me(root.cookie)).organizations).toEqual(
    expect.arrayContaining([
      { id: camille.organizationId, name: 'Organisation camille' },
      { id: root.organizationId, name: 'Organisation admin' },
    ]),
  )

  expect((await list(camille.cookie, '', root.organizationId)).statusCode).toBe(403)
  expect((await list(camille.cookie, '', camille.organizationId)).statusCode).toBe(200)
  expect((await list('', '', root.organizationId)).statusCode).toBe(401)
  const unknown = '00000000-0000-7000-8000-000000000000'
  expect((await list(root.cookie, '', unknown)).statusCode).toBe(404)
  expect((await list(root.cookie, '', 'pas-un-id')).statusCode).toBe(404)
  expect((await list(camille.cookie, '', unknown)).statusCode).toBe(403)
})

test('une organisation garde toujours un ADMIN', async () => {
  const root = await createAccount('admin', 'SUPER_ADMIN')
  const camille = await createAccount('camille')
  const lea = await createAccount('lea')
  await joinTeam(lea, camille)

  // Deux ADMIN se retirent ce rôle en même temps : un seul y parvient.
  const results = await Promise.all([
    changeRoles(db, camille.id, lea.id, [grant('ASSISTANT')]),
    changeRoles(db, lea.id, camille.id, [grant('ASSISTANT')]),
  ])
  expect(results.sort()).toEqual(['forbidden', 'ok'])

  const last = (await rolesIn(camille.id)).includes('ADMIN') ? camille : lea
  expect((await setRoles(last.cookie, last.id, [])).statusCode).toBe(403)
  const refused = await setRoles(root.cookie, last.id, ['ASSISTANT'])
  expect([refused.statusCode, refused.json()]).toEqual([409, { status: 'last_admin' }])
  const remove = (cookie: string) =>
    app.inject({ method: 'POST', url: '/api/account/delete', payload: { password }, headers: headers(cookie) })
  expect((await remove(last.cookie)).json()).toEqual({ status: 'last_admin' })
  expect(await makeSuperAdmin(db, last.email)).toBe('last_admin')

  // L'autre membre peut partir, puis le dernier compte aussi.
  expect((await remove((last === camille ? lea : camille).cookie)).statusCode).toBe(200)
  expect((await remove(last.cookie)).statusCode).toBe(200)
})

test('refuse un rôle, un compte ou un site inconnu', async () => {
  const admin = await createAccount('camille', 'SUPER_ADMIN')
  const lea = await createAccount('lea')
  expect((await setRoles(admin.cookie, lea.id, ['INCONNU'])).statusCode).toBe(400)
  expect((await setRoles(admin.cookie, lea.id, ['ASSISTANT:INCONNU'])).statusCode).toBe(400)
  expect((await setRoles(admin.cookie, lea.id, ['ASSISTANT', 'ASSISTANT:READ'])).statusCode).toBe(400)
  expect((await setRoles(admin.cookie, 'pas-un-id', [])).statusCode).toBe(400)
  expect((await setRoles(admin.cookie, '00000000-0000-7000-8000-000000000000', [])).statusCode).toBe(404)
  const foreign = await app.inject({
    method: 'PUT',
    url: `/api/accounts/${lea.id}/roles`,
    payload: { roles: [] },
    headers: { ...headers(admin.cookie), origin: 'https://ailleurs.example' },
  })
  expect(foreign.statusCode).toBe(403)
  expect(await rolesIn(lea.id)).toEqual(CREATOR)
})

test('la recherche trouve un compte sans exposer de donnée sensible', async () => {
  const admin = await createAccount('camille', 'SUPER_ADMIN')
  const lea = await createAccount('lea')
  const { accounts } = (await list(admin.cookie, 'LEA@', lea.organizationId)).json()
  expect(accounts).toEqual([
    {
      id: lea.id,
      name: 'lea',
      email: lea.email,
      organization: { id: expect.any(String), name: 'Organisation lea' },
      roles: expect.arrayContaining([
        { name: 'ADMIN', claims: [] },
        { name: 'ASSISTANT', claims: expect.arrayContaining(CLAIMS) },
      ]),
      editable: true,
    },
  ])
  expect((await list(admin.cookie, '%')).json().accounts).toEqual([])
})

test('la commande place un seul compte confirmé dans « Regissia »', async () => {
  const camille = await createAccount('camille')
  await post('sign-up', { name: 'Léa', organizationName: 'Fleurs', email: 'lea@example.com', password, acceptTerms: true })
  expect(await makeSuperAdmin(db, 'inconnu@example.com')).toBe('not_found')
  expect(await makeSuperAdmin(db, 'lea@example.com')).toBe('not_found')
  expect(await makeSuperAdmin(db, ' Camille@example.com ')).toBe('ok')
  expect(await makeSuperAdmin(db, 'camille@example.com')).toBe('ok')
  expect(await rolesIn(camille.id)).toEqual(['ACCOUNT', 'ADMIN', 'ASSISTANT', 'SUPER_ADMIN', 'WORKSPACE'])
  expect((await db.select().from(schema.organization)).map(({ name }) => name).sort()).toEqual(['Fleurs', 'Regissia'])

  const hugo = await createAccount('hugo')
  expect(await makeSuperAdmin(db, hugo.email)).toBe('tenant_taken')
  expect(await rolesIn(hugo.id)).toEqual(CREATOR)
})
