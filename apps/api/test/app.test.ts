import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp, type AppOptions } from '../src/app.ts'
import { createPool } from '../src/database.ts'
import { productionConfig, testOptions } from './helpers.ts'

// Ces tests utilisent la vraie base PostgreSQL locale (npm run base).
const options = testOptions()
const deadPool = createPool('postgres://personne:rien@127.0.0.1:1/rien')
let app: FastifyInstance | undefined
let webDirectory: string

async function start(overrides: Partial<AppOptions> = {}) {
  app = await buildApp({ ...options, ...overrides })
  return app
}

beforeAll(async () => {
  webDirectory = await mkdtemp(join(tmpdir(), 'regissia-'))
  await writeFile(join(webDirectory, 'index.html'), '<title>Regissia</title>')
})
afterEach(() => app?.close())
afterAll(async () => {
  await Promise.all([options.pool.end(), deadPool.end()])
  await rm(webDirectory, { recursive: true })
})

test('la base de données répond', async () => {
  const response = await (await start()).inject('/api/health')
  expect(response.statusCode).toBe(200)
  expect(response.json()).toEqual({ status: 'ok' })
})

test('signale une base injoignable sans donner de détail', async () => {
  const response = await (await start({ pool: deadPool })).inject('/api/health')
  expect(response.statusCode).toBe(503)
  expect(response.json()).toEqual({ status: 'database_unavailable' })
})

test('une erreur interne ne révèle rien', async () => {
  const server = await start()
  server.get('/api/panne', () => {
    throw new Error('mot de passe de la base')
  })
  const response = await server.inject('/api/panne')
  expect(response.statusCode).toBe(500)
  expect(response.body).not.toContain('mot de passe')
})

test('une panne de la base pendant une action ne révèle rien', async () => {
  const response = await (await start({ pool: deadPool })).inject({
    method: 'POST',
    url: '/api/account/sign-in',
    payload: { email: 'camille@example.com', password: 'une phrase assez longue' },
  })
  expect([response.statusCode, response.json()]).toEqual([500, { status: 'internal_error' }])
})

test('envoie les en-têtes de protection', async () => {
  const response = await (await start({ config: productionConfig })).inject('/api/health')
  expect(response.headers['content-security-policy']).toContain("default-src 'self'")
  expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(response.headers['strict-transport-security']).toBeDefined()
})

test('sert le frontend sur ses adresses, mais pas sur celles de l’API', async () => {
  const server = await start({ webDirectory })
  const headers = { accept: 'text/html' }
  const page = await server.inject({ url: '/connexion', headers })
  expect(page.statusCode).toBe(200)
  expect(page.body).toContain('Regissia')

  const missing = await server.inject({ url: '/api/inconnu', headers })
  expect(missing.statusCode).toBe(404)
  expect(missing.json()).toEqual({ status: 'not_found' })
})

test('refuse une demande trop volumineuse', async () => {
  const response = await (await start()).inject({
    method: 'POST',
    url: '/api/account/sign-in',
    payload: { email: 'camille@example.com', password: 'x'.repeat(40_000) },
  })
  expect(response.statusCode).toBe(413)
})
