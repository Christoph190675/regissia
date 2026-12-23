import { argon2, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

export const PASSWORD_MIN_LENGTH = 15
export const PASSWORD_MAX_LENGTH = 128

// Minimum recommandé par l'OWASP pour Argon2id : 19 Mio, 2 passes, 1 fil.
const MEMORY = 19_456
const PASSES = 2
const PARALLELISM = 1

const argon2Async = promisify(argon2)

function derive(
  password: string,
  salt: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  length: number,
): Promise<Buffer> {
  return argon2Async('argon2id', {
    message: password.normalize('NFKC'),
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: length,
  })
}

const encode = (value: Buffer) => value.toString('base64').replace(/=+$/, '')

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await derive(password, salt, MEMORY, PASSES, PARALLELISM, 32)
  return `$argon2id$v=19$m=${MEMORY},t=${PASSES},p=${PARALLELISM}$${encode(salt)}$${encode(hash)}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  // Les réglages sont lus dans l'empreinte, pour pouvoir les renforcer plus tard.
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(stored)
  if (!match) return false
  const [, memory, passes, parallelism, salt, hash] = match
  const expected = Buffer.from(hash!, 'base64')
  const actual = await derive(
    password,
    Buffer.from(salt!, 'base64'),
    Number(memory),
    Number(passes),
    Number(parallelism),
    expected.length,
  )
  return timingSafeEqual(actual, expected)
}

/**
 * Cherche le mot de passe dans les fuites connues de Have I Been Pwned.
 * Seuls les 5 premiers caractères de son empreinte quittent le serveur.
 */
export async function isPasswordLeaked(password: string): Promise<boolean> {
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase()
  const response = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
    headers: { 'Add-Padding': 'true' },
    signal: AbortSignal.timeout(2_000),
  })
  if (!response.ok) throw new Error(`Have I Been Pwned a répondu ${response.status}`)

  const suffix = hash.slice(5)
  return (await response.text()).split('\n').some((line) => {
    const [candidate, count] = line.trim().split(':')
    // Les lignes à zéro sont du remplissage ajouté par le service.
    return candidate === suffix && Number(count) > 0
  })
}
