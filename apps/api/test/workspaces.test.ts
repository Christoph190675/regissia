import { eq, ne } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { MAX_DEPTH, MAX_WORKSPACES } from '../src/workspaces.ts'
import { testConfig, testOptions } from './helpers.ts'

const options = testOptions()
const db = createDatabase(options.pool)
const password = 'une phrase assez longue'
let app: FastifyInstance
type Account = { id: string; organizationId: string; cookie: string }
let camille: Account

let visitor = 0
const headers = (cookie: string, organizationId?: string) => ({
  'x-forwarded-for': `192.0.2.${++visitor % 250}`,
  cookie,
  ...(organizationId && { 'x-organization-id': organizationId }),
})

async function createAccount(name: string): Promise<Account> {
  const email = `${name}@example.com`
  const post = (path: string, payload: object) =>
    app.inject({ method: 'POST', url: `/api/account/${path}`, payload, headers: headers('') })
  await post('sign-up', { name, organizationName: 'Fleurs', email, password, acceptTerms: true })
  const [row] = await db
    .update(schema.user)
    .set({ emailVerified: true })
    .where(eq(schema.user.email, email))
    .returning()
  const response = await post('sign-in', { email, password })
  const cookie = String(response.headers['set-cookie']).split(';')[0]!
  return { id: row!.id, organizationId: row!.organizationId, cookie }
}

const request = async (
  account: { cookie: string },
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path = '',
  payload?: object,
  organizationId?: string,
) => {
  const response = await app.inject({
    method,
    url: `/api/workspaces${path}`,
    headers: headers(account.cookie, organizationId),
    ...(payload && { payload }),
  })
  return [response.statusCode, response.json().status]
}
const create = (name: string, parentId: string | null = null, account = camille, organizationId?: string) =>
  request(account, 'POST', '', { name, parentId }, organizationId)
const listing = async (account: { cookie: string }, organizationId?: string) =>
  (await app.inject({ url: '/api/workspaces', headers: headers(account.cookie, organizationId) })).json()

async function idOf(name: string) {
  const [row] = await db.select().from(schema.workspace).where(eq(schema.workspace.name, name))
  return row!.id
}
/** Crée le dossier et renvoie son id. */
async function add(name: string, parentId: string | null = null) {
  expect(await create(name, parentId)).toEqual([200, 'ok'])
  return idOf(name)
}

beforeEach(async () => {
  for (const table of [schema.user, schema.securityEvent, schema.rateLimit, schema.emailQuota]) {
    await db.delete(table)
  }
  await db.delete(schema.organization).where(ne(schema.organization.name, 'Regissia'))
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
  camille = await createAccount('camille')
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

test('crée, renomme, déplace et supprime des dossiers', async () => {
  const clients = await add('Clients')
  const dupont = await add('Dupont', clients)
  const archives = await add('Archives')
  expect(await listing(camille)).toEqual({
    status: 'ok',
    organization: { id: camille.organizationId, name: 'Fleurs' },
    workspaces: expect.arrayContaining([
      { id: clients, parentId: null, name: 'Clients' },
      { id: dupont, parentId: clients, name: 'Dupont' },
      { id: archives, parentId: null, name: 'Archives' },
    ]),
  })

  expect(await request(camille, 'PATCH', `/${dupont}`, { name: ' Durand ' })).toEqual([200, 'ok'])
  expect(await request(camille, 'PATCH', `/${clients}`, { parentId: archives })).toEqual([200, 'ok'])
  const tree = (await listing(camille)).workspaces
  expect(tree).toContainEqual({ id: dupont, parentId: clients, name: 'Durand' })
  expect(tree).toContainEqual({ id: clients, parentId: archives, name: 'Clients' })
  expect(await request(camille, 'PATCH', `/${clients}`, { parentId: null })).toEqual([200, 'ok'])

  // Un dossier qui en contient d'autres ne disparaît pas sans le dire.
  expect(await request(camille, 'DELETE', `/${clients}`)).toEqual([409, 'not_empty'])
  expect(await request(camille, 'DELETE', `/${clients}?withChildren=true`)).toEqual([200, 'ok'])
  expect((await listing(camille)).workspaces).toEqual([{ id: archives, parentId: null, name: 'Archives' }])
})

test('chaque action demande son claim', async () => {
  const id = await add('Clients')
  const lea = await createAccount('lea')
  await db
    .update(schema.user)
    .set({ organizationId: camille.organizationId })
    .where(eq(schema.user.id, lea.id))
  const actions = {
    READ: () => request(lea, 'GET'),
    CREATE: () => create('Nouveau', id, lea),
    WRITE: () => request(lea, 'PATCH', `/${id}`, { name: 'Prospects' }),
    DELETE: () => request(lea, 'DELETE', `/${id}?withChildren=true`),
  }
  const { userRole, userRoleClaim } = schema
  for (const [claim, act] of Object.entries(actions)) {
    // D'abord tous les droits sauf celui qu'il faut, puis seulement celui-là.
    await db.delete(userRole).where(eq(userRole.userId, lea.id))
    await db.insert(userRole).values({ userId: lea.id, role: 'WORKSPACE' })
    const others = ['READ', 'WRITE', 'CREATE', 'DELETE', 'EXPORT', 'IMPORT'].filter((name) => name !== claim)
    await db
      .insert(userRoleClaim)
      .values(others.map((name) => ({ userId: lea.id, role: 'WORKSPACE', claim: name })))
    expect(await act(), claim).toEqual([403, 'forbidden'])

    await db.delete(userRoleClaim).where(eq(userRoleClaim.userId, lea.id))
    await db.insert(userRoleClaim).values({ userId: lea.id, role: 'WORKSPACE', claim })
    expect(await act(), claim).toEqual([200, 'ok'])
  }
  expect(await request({ cookie: '' }, 'GET')).toEqual([401, 'signed_out'])
})

test('une organisation ne voit ni ne touche les dossiers d’une autre', async () => {
  const id = await add('Clients')
  const hugo = await createAccount('hugo')
  expect((await listing(hugo)).workspaces).toEqual([])
  expect(await create('Intrus', id, hugo)).toEqual([404, 'not_found'])
  expect(await request(hugo, 'PATCH', `/${id}`, { name: 'Pris' })).toEqual([404, 'not_found'])
  expect(await request(hugo, 'DELETE', `/${id}`)).toEqual([404, 'not_found'])
  expect(await create('Intrus', null, hugo, camille.organizationId)).toEqual([403, 'forbidden'])
  expect(await request(hugo, 'GET', '', undefined, camille.organizationId)).toEqual([403, 'forbidden'])

  // La base elle-même refuse un parent d'une autre organisation.
  const foreign = db
    .insert(schema.workspace)
    .values({ organizationId: hugo.organizationId, parentId: id, name: 'Intrus' })
  await expect(foreign).rejects.toMatchObject({ cause: { constraint: 'workspace_parent_fk' } })
})

test('un SUPER_ADMIN gère les dossiers de l’organisation choisie', async () => {
  const id = await add('Clients')
  const root = await createAccount('admin')
  await db.insert(schema.userRole).values({ userId: root.id, role: 'SUPER_ADMIN' })
  const { organizationId } = camille
  expect((await listing(root)).workspaces).toEqual([])
  expect(await listing(root, organizationId)).toMatchObject({
    organization: { id: organizationId },
    workspaces: [{ id }],
  })
  expect(await create('Ajout', id, root, organizationId)).toEqual([200, 'ok'])
  expect((await listing(camille)).workspaces).toHaveLength(2)
  expect((await listing(root)).workspaces).toEqual([])
})

test('refuse deux fois le même nom au même endroit', async () => {
  const clients = await add('Été')
  expect(await create('ÉTÉ')).toEqual([409, 'name_taken'])
  expect(await create('E\u0301te\u0301')).toEqual([409, 'name_taken'])
  await add('été', clients)
  expect(await request(camille, 'PATCH', `/${await idOf('été')}`, { parentId: null })).toEqual([409, 'name_taken'])
  // Changer seulement les majuscules d'un dossier reste possible.
  expect(await request(camille, 'PATCH', `/${clients}`, { name: 'ÉTÉ' })).toEqual([200, 'ok'])
})

test('un dossier ne peut pas aller dans lui-même, même avec deux déplacements simultanés', async () => {
  const a = await add('A')
  const b = await add('B')
  const move = (id: string, parentId: string) => request(camille, 'PATCH', `/${id}`, { parentId })
  expect(await move(a, a)).toEqual([422, 'invalid_move'])
  const results = await Promise.all([move(a, b), move(b, a)])
  expect(results.map(([, status]) => status).sort()).toEqual(['invalid_move', 'ok'])
})

test('limite la profondeur et le nombre de dossiers', async () => {
  let parent: string | null = null
  for (let level = 1; level <= MAX_DEPTH; level++) parent = await add(`Niveau ${level}`, parent)
  expect(await create('Trop bas', parent)).toEqual([422, 'too_deep'])
  const other = await add('Autre')
  await add('Dans autre', other)
  const move = { parentId: await idOf(`Niveau ${MAX_DEPTH - 1}`) }
  expect(await request(camille, 'PATCH', `/${other}`, move)).toEqual([422, 'too_deep'])

  const { organizationId } = camille
  const missing = MAX_WORKSPACES - (await db.$count(schema.workspace))
  await db
    .insert(schema.workspace)
    .values(Array.from({ length: missing }, (_, i) => ({ organizationId, name: `Dossier ${i}` })))
  expect(await create('De trop')).toEqual([422, 'too_many_workspaces'])
})

test('refuse une saisie incorrecte ou un dossier inconnu', async () => {
  const id = await add('Clients')
  const unknown = '00000000-0000-7000-8000-000000000000'
  for (const name of ['', '   ', 'a\u0000b', 'a\nb', 'x'.repeat(101)]) {
    expect(await create(name), JSON.stringify(name)).toEqual([400, 'invalid_request'])
  }
  expect(await create('Dossier', 'pas-un-id')).toEqual([400, 'invalid_request'])
  expect(await create('Dossier', unknown)).toEqual([404, 'not_found'])
  expect(await request(camille, 'PATCH', `/${id}`, {})).toEqual([400, 'invalid_request'])
  expect(await request(camille, 'PATCH', `/${id}`, { parentId: unknown })).toEqual([404, 'not_found'])
  expect(await request(camille, 'PATCH', `/${unknown}`, { name: 'X' })).toEqual([404, 'not_found'])
  expect(await request(camille, 'DELETE', `/${unknown}`)).toEqual([404, 'not_found'])
})

test('les dossiers disparaissent avec l’organisation, pas avec un de ses membres', async () => {
  await add('Clients')
  const lea = await createAccount('lea')
  const { user, workspace } = schema
  await db.update(user).set({ organizationId: camille.organizationId }).where(eq(user.id, lea.id))
  await db.delete(user).where(eq(user.id, camille.id))
  expect(await db.$count(workspace)).toBe(1)
  await db.delete(user).where(eq(user.id, lea.id))
  expect(await db.$count(workspace)).toBe(0)
})
