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
const answers = { identity: 'Une fleuriste', audience: 'Des mariés', priority: 'Répondre vite' }
const none = { identity: '', audience: '', priority: '' }
const context = { answers, instructions: null as string | null }
const composed = [
  'Qui je suis et ce que je fais :\nUne fleuriste',
  'Pour qui je travaille :\nDes mariés',
  'Ce qui compte le plus pour moi :\nRépondre vite',
].join('\n\n')
const neutral = { description: '', icon: 'folder', color: 'plum', assistants: 0 }

const create = (name: string, parentId: string | null = null, account = camille, organizationId?: string) =>
  request(account, 'POST', '', { name, parentId, context }, organizationId)
const contextOf = async (id: string, account: { cookie: string } = camille) =>
  (await app.inject({ url: `/api/workspaces/${id}/context`, headers: headers(account.cookie) })).json().context
const listing = async (account: { cookie: string }, organizationId?: string) =>
  (await app.inject({ url: '/api/workspaces', headers: headers(account.cookie, organizationId) })).json()

async function idOf(name: string) {
  const [row] = await db.select().from(schema.workspace).where(eq(schema.workspace.name, name))
  return row!.id
}
/** Crée le dossier et renvoie son id. */
async function add(name: string, parentId: string | null = null, extra: object = {}) {
  expect(await request(camille, 'POST', '', { name, parentId, context, ...extra })).toEqual([200, 'ok'])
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
      { id: clients, parentId: null, name: 'Clients', ...neutral },
      { id: dupont, parentId: clients, name: 'Dupont', ...neutral },
      { id: archives, parentId: null, name: 'Archives', ...neutral },
    ]),
  })

  expect(await request(camille, 'PATCH', `/${dupont}`, { name: ' Durand ' })).toEqual([200, 'ok'])
  expect(await request(camille, 'PATCH', `/${clients}`, { parentId: archives })).toEqual([200, 'ok'])
  const tree = (await listing(camille)).workspaces
  expect(tree).toContainEqual({ id: dupont, parentId: clients, name: 'Durand', ...neutral })
  expect(tree).toContainEqual({ id: clients, parentId: archives, name: 'Clients', ...neutral })
  expect(await request(camille, 'PATCH', `/${clients}`, { parentId: null })).toEqual([200, 'ok'])

  // Un dossier qui en contient d'autres ne disparaît pas sans le dire.
  expect(await request(camille, 'DELETE', `/${clients}`)).toEqual([409, 'not_empty'])
  expect(await request(camille, 'DELETE', `/${clients}?withChildren=true`)).toEqual([200, 'ok'])
  expect((await listing(camille)).workspaces).toEqual([{ id: archives, parentId: null, name: 'Archives', ...neutral }])
})

test('chaque action demande son claim', async () => {
  const id = await add('Clients')
  const lea = await createAccount('lea')
  await db
    .update(schema.user)
    .set({ organizationId: camille.organizationId })
    .where(eq(schema.user.id, lea.id))
  const actions = {
    READ: async () => {
      const preview = await request(lea, 'POST', '/instructions', { parentId: id, answers })
      expect(await request(lea, 'GET', `/${id}/context`)).toEqual(preview)
      expect(await request(lea, 'GET')).toEqual(preview)
      return preview
    },
    CREATE: async () => {
      const imported = await request(lea, 'POST', `/${id}/import`, { folders: [{ name: 'Repris', children: [] }] })
      expect(await create('Nouveau', id, lea)).toEqual(imported)
      return imported
    },
    WRITE: () => request(lea, 'PATCH', `/${id}`, { name: 'Prospects', color: 'blue', context }),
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
  expect(await request(hugo, 'GET', `/${id}/context`)).toEqual([404, 'not_found'])
  expect(await request(hugo, 'POST', '/instructions', { parentId: id, answers })).toEqual([404, 'not_found'])
  expect(await request(hugo, 'PATCH', `/${id}`, { context })).toEqual([404, 'not_found'])
  expect(await request(hugo, 'POST', `/${id}/import`, { folders: [{ name: 'Intrus', children: [] }] })).toEqual([404, 'not_found'])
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

test('l’apparence est facultative, et se change sans toucher au reste', async () => {
  const id = await add('Clients', null, { description: ' Suivi ', icon: 'heart', color: 'blue' })
  const row = async () => (await listing(camille)).workspaces[0]
  expect(await row()).toEqual({ id, parentId: null, name: 'Clients', description: 'Suivi', icon: 'heart', color: 'blue', assistants: 0 })
  const before = await contextOf(id)
  const change = { description: '', icon: 'star', color: 'teal' }
  expect(await request(camille, 'PATCH', `/${id}`, change)).toEqual([200, 'ok'])
  expect(await row()).toMatchObject({ name: 'Clients', ...change })
  expect(await contextOf(id)).toEqual(before)
  expect(await request(camille, 'PATCH', `/${id}`, { context: { answers, instructions: 'Autre' } })).toEqual([200, 'ok'])
  expect(await row()).toMatchObject({ name: 'Clients', ...change })
  for (const wrong of [{ icon: 'dragon' }, { color: '#fff' }, { description: 'x'.repeat(201) }, { description: 'a\nb' }]) {
    expect(await request(camille, 'PATCH', `/${id}`, wrong), JSON.stringify(wrong)).toEqual([400, 'invalid_request'])
  }
})

test('un espace garde ses réponses et le texte validé', async () => {
  const preview = { method: 'POST', url: '/api/workspaces/instructions', payload: { parentId: null, answers } } as const
  const response = await app.inject({ ...preview, headers: headers(camille.cookie) })
  expect(response.json()).toEqual({ status: 'ok', instructions: composed })
  expect((await listing(camille)).workspaces).toEqual([])

  const inherited = { identity: [], audience: [], priority: [] }
  const asComposed = { answers, inherited, instructions: composed, correctedFrom: null, outdated: false, complete: true }
  // Renvoyer le texte composé, même avec les retours à la ligne de Windows, n'est pas une correction.
  const id = await add('Clients', null, {
    context: { answers, instructions: `${composed.replaceAll('\n', '\r\n')} ` },
  })
  expect(await contextOf(id)).toEqual(asComposed)

  const corrected = { answers, instructions: 'Je suis fleuriste.\n<b>Merci</b>' }
  expect(await request(camille, 'PATCH', `/${id}`, { context: corrected })).toEqual([200, 'ok'])
  expect(await contextOf(id)).toEqual({ ...asComposed, instructions: corrected.instructions, correctedFrom: composed })
  expect(await request(camille, 'PATCH', `/${id}`, { context })).toEqual([200, 'ok'])
  expect(await contextOf(id)).toEqual(asComposed)
})

test('chaque question demande une réponse, saisie ou héritée', async () => {
  const partial = { answers: { ...answers, audience: ' \n ' }, instructions: 'Un texte' }
  const missing = [422, 'missing_answer']
  expect(await request(camille, 'POST', '', { name: 'Clients', parentId: null, context: partial })).toEqual(missing)
  expect(await request(camille, 'POST', '/instructions', { parentId: null, ...partial })).toEqual(missing)
  const id = await add('Clients')
  expect(await request(camille, 'PATCH', `/${id}`, { context: partial })).toEqual(missing)
  expect(await contextOf(id)).toMatchObject({ answers, instructions: composed })
  await add('Dupont', id, { context: partial })

  const save = (change: object) => request(camille, 'PATCH', `/${id}`, { context: { ...context, ...change } })
  // La plus longue saisie permise passe, accents compris.
  expect(await save({ instructions: 'é'.repeat(20_000) })).toEqual([200, 'ok'])
  for (const change of [
    { instructions: '' },
    { instructions: ' \n ' },
    { instructions: 'x'.repeat(20_001) },
    { instructions: 'a\u0000b' },
    { answers: { ...answers, identity: 'x'.repeat(501) } },
    { answers: { ...answers, identity: 'a\u0000b' } },
    { answers: { identity: 'Seule' } },
  ]) {
    expect(await save(change)).toEqual([400, 'invalid_request'])
  }
  expect(await request(camille, 'POST', '', { name: 'Sans contexte', parentId: null })).toEqual([400, 'invalid_request'])
})

test('un sous-espace hérite question par question, sur plusieurs niveaux', async () => {
  const top = await add('Fleurs')
  const middle = await add('Mariages', top, {
    context: { answers: { ...none, audience: 'Des wedding planners' }, instructions: null },
  })
  const bottom = await add('Été', middle, {
    context: { answers: { ...none, audience: 'Des couples pressés' }, instructions: null },
  })
  expect(await contextOf(bottom)).toEqual({
    answers: { ...none, audience: 'Des couples pressés' },
    inherited: {
      identity: [{ id: top, name: 'Fleurs', answer: 'Une fleuriste' }],
      audience: [
        { id: top, name: 'Fleurs', answer: 'Des mariés' },
        { id: middle, name: 'Mariages', answer: 'Des wedding planners' },
      ],
      priority: [{ id: top, name: 'Fleurs', answer: 'Répondre vite' }],
    },
    instructions: composed.replace('Des mariés', 'Des mariés\nDes wedding planners\nDes couples pressés'),
    correctedFrom: null,
    outdated: false,
    complete: true,
  })
})

test('un sous-espace suit son parent, sauf s’il a été corrigé à la main', async () => {
  const top = await add('Fleurs')
  const own = { answers: none, instructions: null }
  const follows = await add('Suit', top, { context: own })
  const corrected = await add('Corrigé', top, { context: { ...own, instructions: 'Mon texte' } })
  expect(await contextOf(corrected)).toMatchObject({ correctedFrom: composed, outdated: false })

  // Une correction à la main dans le parent ne concerne que lui.
  await request(camille, 'PATCH', `/${top}`, { context: { answers, instructions: 'Texte du parent' } })
  expect(await contextOf(follows)).toMatchObject({ instructions: composed })
  expect(await contextOf(corrected)).toMatchObject({ outdated: false })

  const changed = { ...answers, priority: 'Soigner les bouquets' }
  await request(camille, 'PATCH', `/${top}`, { context: { answers: changed, instructions: null } })
  const next = composed.replace('Répondre vite', 'Soigner les bouquets')
  expect(await contextOf(follows)).toMatchObject({ instructions: next, correctedFrom: null, outdated: false })
  expect(await contextOf(corrected)).toMatchObject({ instructions: 'Mon texte', correctedFrom: composed, outdated: true })
  // Valider à nouveau le même texte éteint l'alerte.
  await request(camille, 'PATCH', `/${corrected}`, { context: { ...own, instructions: 'Mon texte' } })
  expect(await contextOf(corrected)).toMatchObject({ correctedFrom: next, outdated: false })
})

test('un sous-espace déplacé hérite de son nouveau parent, ou perd ses réponses héritées', async () => {
  const fleurs = await add('Fleurs')
  const video = await add('Vidéo', null, {
    context: { answers: { ...answers, identity: 'Un monteur vidéo' }, instructions: null },
  })
  const id = await add('Clients', fleurs, { context: { answers: none, instructions: null } })
  await request(camille, 'PATCH', `/${id}`, { parentId: video })
  expect((await contextOf(id)).instructions).toContain('Un monteur vidéo')
  await request(camille, 'PATCH', `/${id}`, { parentId: null })
  expect(await contextOf(id)).toMatchObject({ instructions: '', complete: false })
})

test('un espace créé avant les contextes reste utilisable et peut être complété', async () => {
  const { organizationId } = camille
  await db.insert(schema.workspace).values({ organizationId, name: 'Ancien' })
  const id = await idOf('Ancien')
  expect((await listing(camille)).workspaces).toEqual([{ id, parentId: null, name: 'Ancien', ...neutral }])
  expect(await contextOf(id)).toMatchObject({ answers: none, instructions: '', complete: false })
  expect(await request(camille, 'PATCH', `/${id}`, { name: 'Clients' })).toEqual([200, 'ok'])
  // Rien à hériter : les trois réponses sont demandées.
  const empty = { answers: none, instructions: null }
  expect(await request(camille, 'POST', '', { name: 'Enfant', parentId: id, context: empty })).toEqual([422, 'missing_answer'])
  expect(await request(camille, 'PATCH', `/${id}`, { context })).toEqual([200, 'ok'])
  expect(await contextOf(id)).toMatchObject({ instructions: composed, complete: true })
})

const folder = (name: string, ...children: object[]) => ({ name, children })
const importInto = async (id: string, folders: object[]) =>
  (
    await app.inject({
      method: 'POST',
      url: `/api/workspaces/${id}/import`,
      headers: headers(camille.cookie),
      payload: { folders },
    })
  ).json()

test('reprend des dossiers comme sous-espaces, à la même place', async () => {
  const clients = await add('Clients', null, { icon: 'heart', color: 'blue' })
  const known = await add('Été', clients, { icon: 'star' })
  const result = await importInto(clients, [folder('ÉTÉ', folder('Devis', folder('2026'))), folder('Dupont')])
  const id = { devis: await idOf('Devis'), year: await idOf('2026'), dupont: await idOf('Dupont') }
  // Les identifiants suivent l'ordre demandé, et l'espace existant n'est ni recréé ni modifié.
  expect(result).toEqual({
    status: 'ok',
    folders: [
      { id: known, children: [{ id: id.devis, children: [{ id: id.year, children: [] }] }] },
      { id: id.dupont, children: [] },
    ],
  })
  const tree = (await listing(camille)).workspaces
  expect(tree).toHaveLength(5)
  expect(tree).toContainEqual({ id: known, parentId: clients, name: 'Été', ...neutral, icon: 'star' })
  expect(tree).toContainEqual({ id: id.year, parentId: id.devis, name: '2026', ...neutral, icon: 'heart', color: 'blue' })
  expect(await contextOf(id.dupont)).toMatchObject({ answers: none, instructions: composed, complete: true })
})

test('une reprise refusée ne crée aucun espace', async () => {
  const clients = await add('Clients')
  let deep = folder('Fond')
  for (let level = 2; level < MAX_DEPTH; level++) deep = folder(`N${level}`, deep)
  expect(await importInto(clients, [folder('Bon'), folder('Trop', deep)])).toEqual({ status: 'too_deep' })
  expect(await importInto(clients, [folder('a'), folder('A')])).toEqual({ status: 'name_taken' })
  expect(await importInto(clients, [folder('a', folder('b'), folder('B'))])).toEqual({ status: 'name_taken' })
  for (const wrong of [[], [{ name: 'x' }], [folder(' ')], [folder('a', folder('x'.repeat(101)))]]) {
    expect(await importInto(clients, wrong), JSON.stringify(wrong)).toEqual({ status: 'invalid_request' })
  }
  expect((await listing(camille)).workspaces).toHaveLength(1)

  const { organizationId } = camille
  await db.insert(schema.workspace).values({ organizationId, name: 'Ancien' })
  expect(await importInto(await idOf('Ancien'), [folder('a')])).toEqual({ status: 'missing_answer' })
  await db
    .insert(schema.workspace)
    .values(Array.from({ length: MAX_WORKSPACES - 3 }, (_, i) => ({ organizationId, name: `Dossier ${i}` })))
  expect(await importInto(clients, [folder('a'), folder('b')])).toEqual({ status: 'too_many_workspaces' })
  expect((await listing(camille)).workspaces).toHaveLength(MAX_WORKSPACES - 1)
  expect(await importInto(clients, [folder('a', folder('b'))])).toEqual({ status: 'too_many_workspaces' })
  expect(await importInto(clients, [folder('a')])).toMatchObject({ status: 'ok' })
})
