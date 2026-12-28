import { strFromU8, unzipSync } from 'fflate'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { MAX_PER_ORGANIZATION } from '../src/competences.ts'
import { createDatabase } from '../src/database.ts'
import * as schema from '../src/schema.ts'
import { composeCompetence } from '../src/skill.ts'
import { testConfig, testOptions } from './helpers.ts'
import { chiffrage, clearDatabase, createTeam, devis, relance, type Account } from './team.ts'

const options = testOptions()
const db = createDatabase(options.pool)
let app: FastifyInstance
const { headers, createAccount, restrict, call, status, addSpace, addCompetence } = createTeam(() => app, db)
let camille: Account

const read = async (id: string) => (await call(camille, 'GET', `/competences/${id}`)).body.competence
const list = async (account = camille) => (await call(account, 'GET', '/competences')).body.competences

beforeEach(async () => {
  await clearDatabase(db)
  app = await buildApp({ ...options, config: { ...testConfig, trustedProxies: 1 } })
  camille = await createAccount('camille')
})
afterEach(() => app.close())
afterAll(() => options.pool.end())

test('montre le texte sans rien enregistrer, crée, puis relit', async () => {
  const text = composeCompetence(relance)
  expect((await call(camille, 'POST', '/competences/preview', relance)).body).toEqual({ status: 'ok', text })
  expect(await list()).toEqual([])

  const id = await addCompetence(camille, { ...relance, name: ' Relance de facture ', activity: ' Écrire un rappel poli\r\n' })
  await addCompetence(camille, chiffrage)
  expect(await read(id)).toEqual({ id, ...relance, complete: true, text, assistants: [] })
  expect(await list()).toEqual([
    expect.objectContaining({ name: 'Chiffrage' }),
    { id, name: relance.name, description: relance.description, complete: true, assistants: 0 },
  ])
})

test('refuse un texte manquant, un nom déjà pris et une saisie invalide', async () => {
  const id = await addCompetence(camille, relance)
  for (const field of ['description', 'activity', 'audience', 'checks', 'limits']) {
    const blank = { ...chiffrage, [field]: ' \n ' }
    expect(await status(camille, 'POST', '/competences', blank)).toEqual([422, 'missing_answer'])
    expect(await status(camille, 'POST', '/competences/preview', blank)).toEqual([422, 'missing_answer'])
    expect(await status(camille, 'PATCH', `/competences/${id}`, { [field]: '' })).toEqual([422, 'missing_answer'])
  }
  for (const wrong of [
    { name: ' ' },
    { name: 'a\nb' },
    { name: 'x'.repeat(61) },
    { description: 'x'.repeat(1_001) },
    { activity: 'x'.repeat(20_001) },
    { audience: 'x'.repeat(2_001) },
    { checks: 'x'.repeat(2_001) },
    { limits: 'a\0b' },
  ]) {
    expect(await status(camille, 'POST', '/competences', { ...chiffrage, ...wrong })).toEqual([400, 'invalid_request'])
  }
  expect(await status(camille, 'POST', '/competences', { ...chiffrage, name: 'RELANCE de facture' })).toEqual([409, 'name_taken'])
  const other = await addCompetence(camille, chiffrage)
  expect(await status(camille, 'PATCH', `/competences/${other}`, { name: relance.name })).toEqual([409, 'name_taken'])
  expect(await list()).toHaveLength(2)

  // Les plus longs textes permis passent, même accentués.
  const long = { activity: 'é'.repeat(20_000), audience: 'é'.repeat(2_000), checks: 'é'.repeat(2_000), limits: 'é'.repeat(2_000) }
  expect(await status(camille, 'PATCH', `/competences/${id}`, long)).toEqual([200, 'ok'])
})

test('une compétence issue d’une mission se complète à la première modification', async () => {
  const { organizationId } = camille
  const old = { ...relance, audience: '', checks: '', limits: '' }
  const [row] = await db.insert(schema.competence).values({ organizationId, ...old }).returning()
  expect(await read(row!.id)).toMatchObject({ complete: false, audience: '' })
  expect(await status(camille, 'PATCH', `/competences/${row!.id}`, { name: 'Autre' })).toEqual([422, 'missing_answer'])
  const { audience, checks, limits } = relance
  expect(await status(camille, 'PATCH', `/competences/${row!.id}`, { audience, checks, limits })).toEqual([200, 'ok'])
  expect(await read(row!.id)).toMatchObject({ ...relance, complete: true })
})

test('limite le nombre de compétences de l’organisation', async () => {
  const { organizationId } = camille
  const values = Array.from({ length: MAX_PER_ORGANIZATION }, (_, index) => ({ organizationId, ...relance, name: `n${index}` }))
  await db.insert(schema.competence).values(values)
  expect(await status(camille, 'POST', '/competences', chiffrage)).toEqual([422, 'too_many_competences'])
})

test('nomme les assistants qui l’utilisent, et les laisse en place une fois supprimée', async () => {
  const id = await addCompetence(camille)
  const spaces = [await addSpace(camille), await addSpace(camille, 'Fournisseurs')]
  for (const space of spaces) {
    await call(camille, 'POST', `/workspaces/${space}/assistants`, { ...devis, competenceIds: [id] })
  }
  expect((await read(id)).assistants.map(({ workspace }: { workspace: object }) => workspace)).toEqual([
    { id: spaces[0], name: 'Clients' },
    { id: spaces[1], name: 'Fournisseurs' },
  ])
  expect(await list()).toMatchObject([{ assistants: 2 }])

  // Supprimer un espace ne touche pas à la liste commune.
  await call(camille, 'DELETE', `/workspaces/${spaces[1]}?withChildren=true`)
  expect(await list()).toMatchObject([{ assistants: 1 }])
  expect(await status(camille, 'DELETE', `/competences/${id}`)).toEqual([200, 'ok'])
  expect(await status(camille, 'GET', `/competences/${id}`)).toEqual([404, 'not_found'])
  expect(await db.$count(schema.assistant)).toBe(1)
  expect(await db.$count(schema.assistantCompetence)).toBe(0)
})

test('se télécharge en un skill, sans rien d’autre que ses textes', async () => {
  const id = await addCompetence(camille, { ...relance, name: 'Relancé d’été' })
  const response = await app.inject({ url: `/api/competences/${id}/skill`, headers: headers(camille.cookie) })
  expect(response.headers['content-disposition']).toBe('attachment; filename="relance-d-ete.zip"')
  const files = unzipSync(response.rawPayload)
  expect(Object.keys(files)).toEqual(['relance-d-ete/SKILL.md'])
  expect(strFromU8(files['relance-d-ete/SKILL.md']!)).toContain((await read(id)).text)
})

test('chaque action demande son propre droit sur les assistants', async () => {
  const id = await addCompetence(camille)
  const lea = await createAccount('lea')
  const actions: Record<string, [Parameters<typeof call>[1], string, object?][]> = {
    READ: [
      ['GET', '/competences'],
      ['GET', `/competences/${id}`],
      ['POST', '/competences/preview', relance],
    ],
    CREATE: [['POST', '/competences', relance]],
    WRITE: [['PATCH', `/competences/${id}`, { name: 'Renommée' }]],
    EXPORT: [['GET', `/competences/${id}/skill`]],
    DELETE: [['DELETE', `/competences/${id}`]],
  }
  for (const [claim, requests] of Object.entries(actions)) {
    const others = Object.keys(actions).filter((name) => name !== claim)
    for (const [method, url, payload] of requests) {
      expect(await status({ cookie: '' }, method, url, payload)).toEqual([401, 'signed_out'])
      await restrict(lea, others, camille)
      expect(await status(lea, method, url, payload)).toEqual([403, 'forbidden'])
      await restrict(lea, [claim], camille)
      const options = { method, url: `/api${url}`, headers: headers(lea.cookie), ...(payload && { payload }) }
      expect((await app.inject(options)).statusCode).toBe(200)
    }
  }
})

test('une autre organisation ne voit, ne change et n’utilise rien', async () => {
  const id = await addCompetence(camille)
  const hugo = await createAccount('hugo')
  expect(await list(hugo)).toEqual([])
  for (const [method, url, payload] of [
    ['GET', `/competences/${id}`],
    ['PATCH', `/competences/${id}`, { name: 'Prise' }],
    ['DELETE', `/competences/${id}`],
    ['GET', `/competences/${id}/skill`],
  ] as const) {
    expect(await status(hugo, method, url, payload)).toEqual([404, 'not_found'])
  }
  // Le même nom reste libre ailleurs.
  expect(await status(hugo, 'POST', '/competences', chiffrage)).toEqual([200, 'ok'])

  const space = await addSpace(hugo)
  const borrowed = { ...devis, competenceIds: [id] }
  expect(await status(hugo, 'POST', `/workspaces/${space}/assistants`, borrowed)).toEqual([422, 'unknown_competence'])
  const own = (await call(hugo, 'POST', `/workspaces/${space}/assistants`, devis)).body.id
  expect(await status(hugo, 'PATCH', `/assistants/${own}`, { competenceIds: [id] })).toEqual([422, 'unknown_competence'])
  // La base elle-même refuse le lien, quelle que soit l'organisation annoncée.
  for (const { organizationId } of [camille, hugo]) {
    const link = { organizationId, assistantId: own, competenceId: id }
    await expect(db.insert(schema.assistantCompetence).values(link)).rejects.toThrow()
  }
  expect(await read(id)).toMatchObject({ name: chiffrage.name, assistants: [] })
})
