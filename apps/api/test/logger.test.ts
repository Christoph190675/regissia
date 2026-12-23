import { afterAll, beforeEach, expect, test } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createDatabase } from '../src/database.ts'
import { emailQuota, rateLimit, signInAttempt, user } from '../src/schema.ts'
import type { Email } from '../src/mailer.ts'
import { testOptions } from './helpers.ts'

const outbox: Email[] = []
const options = testOptions(outbox)
const db = createDatabase(options.pool)
const email = 'camille@example.com'
const password = 'une phrase assez longue'

beforeEach(async () => {
  for (const table of [user, rateLimit, emailQuota, signInAttempt]) await db.delete(table)
})
afterAll(() => options.pool.end())

test('le journal ne contient ni e-mail, ni mot de passe, ni jeton', async () => {
  let journal = ''
  const app = await buildApp({
    ...options,
    logger: { write: (line) => (journal += line) },
    sendEmail: async (message) => {
      outbox.push(message)
      throw new Error(`refus de ${message.to}`)
    },
  })
  // Une valeur refusée par la base : Drizzle et PostgreSQL la citent dans leurs erreurs.
  app.post('/api/panne', () =>
    db
      .insert(user)
      .values({ name: 'Prénom secret', email: 'CAMILLE@example.com', termsVersion: '1', termsAcceptedAt: new Date() }),
  )
  const post = (path: string, payload: object = {}) =>
    app.inject({ method: 'POST', url: `/api/${path}`, payload })

  await post('account/sign-up', { name: 'Camille', email, password, acceptTerms: true })
  const token = /#token=(\S+)/.exec(outbox.at(-1)!.text)![1]!
  await post('account/verify-email', { token })
  const signedIn = await post('account/sign-in', { email, password })
  expect(signedIn.statusCode).toBe(200)
  expect((await post('panne')).statusCode).toBe(500)
  await app.inject({ url: `/api/accounts?${new URLSearchParams({ search: email })}` })
  await app.close()

  expect(journal).toContain('e-mail non envoyé')
  expect(journal).toContain('erreur interne')
  expect(journal).toContain('23514')
  const cookie = /=([^;]+)/.exec(String(signedIn.headers['set-cookie']))![1]!
  for (const secret of [email, encodeURIComponent(email), 'CAMILLE@', password, token, cookie, 'Prénom secret']) {
    expect(journal).not.toContain(secret)
  }
})
