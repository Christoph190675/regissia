import { createHmac } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type { Database } from './database.ts'
import { signInAttempt } from './schema.ts'

const MAX_FAILURES = 10
const BLOCK = sql`interval '15 minutes'`

/** Empreinte d'une adresse, pour compter les demandes sans conserver l'e-mail. */
export function hashEmail(address: string, secret: string): string {
  return createHmac('sha256', secret).update(address).digest('hex')
}

export type Attempt = 'allowed' | 'last' | 'blocked'

/**
 * Compte un essai avant de vérifier le mot de passe. Compter après laisserait
 * passer de nombreux essais lancés en même temps.
 */
export async function countAttempt(db: Database, emailHash: string): Promise<Attempt> {
  const { failures, windowStart, blockedUntil } = signInAttempt
  const expired = sql`coalesce(${blockedUntil}, ${windowStart} + ${BLOCK}) <= now()`
  const [row] = await db
    .insert(signInAttempt)
    .values({ emailHash, failures: 1 })
    .onConflictDoUpdate({
      target: signInAttempt.emailHash,
      set: {
        failures: sql`case when ${expired} then 1 else ${failures} + 1 end`,
        windowStart: sql`case when ${expired} then now() else ${windowStart} end`,
        blockedUntil: sql`case
          when ${expired} then null
          when ${blockedUntil} is null and ${failures} + 1 >= ${MAX_FAILURES} then now() + ${BLOCK}
          else ${blockedUntil}
        end`,
      },
    })
    .returning({ failures })

  if (row!.failures > MAX_FAILURES) return 'blocked'
  return row!.failures === MAX_FAILURES ? 'last' : 'allowed'
}

export async function clearAttempts(db: Database, emailHash: string): Promise<void> {
  await db.delete(signInAttempt).where(eq(signInAttempt.emailHash, emailHash))
}
