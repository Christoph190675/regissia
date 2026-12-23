import { createHash } from 'node:crypto'
import { afterEach, expect, test, vi } from 'vitest'
import { hashPassword, isPasswordLeaked, verifyPassword } from '../src/password.ts'

afterEach(() => vi.unstubAllGlobals())

test('hache avec les réglages recommandés, et jamais deux fois pareil', async () => {
  const first = await hashPassword('une phrase assez longue')
  expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/)
  expect(await hashPassword('une phrase assez longue')).not.toBe(first)
  expect(await verifyPassword('une phrase assez longue', first)).toBe(true)
  expect(await verifyPassword('une autre phrase longue', first)).toBe(false)
})

test('accepte un accent saisi de deux façons', async () => {
  const hash = await hashPassword('café'.normalize('NFC'))
  expect(await verifyPassword('café'.normalize('NFD'), hash)).toBe(true)
})

test('refuse une empreinte illisible', async () => {
  expect(await verifyPassword('peu importe', 'abc')).toBe(false)
})

test('reconnaît une fuite sans envoyer le mot de passe', async () => {
  const hash = createHash('sha1').update('motdepasse').digest('hex').toUpperCase()
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    return new Response(`${'0'.repeat(35)}:0\r\n${hash.slice(5)}:42\r\n`)
  })
  expect(await isPasswordLeaked('motdepasse')).toBe(true)
  expect(calls).toEqual([`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`])
})

test('ignore le remplissage ajouté par le service', async () => {
  const hash = createHash('sha1').update('motdepasse').digest('hex').toUpperCase()
  vi.stubGlobal('fetch', async () => new Response(`${hash.slice(5)}:0`))
  expect(await isPasswordLeaked('motdepasse')).toBe(false)
})
