import { and, lt, notExists, eq, sql } from 'drizzle-orm'
import type { Database } from './database.ts'
import {
  emailQuota,
  invitation,
  organization,
  rateLimit,
  securityEvent,
  session,
  signInAttempt,
  toolLink,
  user,
  verification,
} from './schema.ts'

const DAY = 24 * 3_600_000

/** Efface ce qui ne sert plus. Peut être relancé à tout moment sans risque. */
export async function purgeExpired(db: Database): Promise<void> {
  const now = sql`now()`
  const yesterday = sql`now() - interval '1 day'`
  await db.delete(session).where(lt(session.expiresAt, now))
  await db.delete(verification).where(lt(verification.expiresAt, now))
  await db.delete(invitation).where(lt(invitation.expiresAt, now))
  await db.delete(toolLink).where(lt(toolLink.expiresAt, now))
  await db.delete(securityEvent).where(lt(securityEvent.createdAt, sql`now() - interval '6 months'`))
  // Reste d'une inscription interrompue. L'âge est lu dans l'identifiant (uuidv7).
  await db.delete(organization).where(
    and(
      sql`uuid_extract_timestamp(${organization.id}) < ${yesterday}`,
      sql`lower(${organization.name}) <> 'regissia'`,
      notExists(db.select().from(user).where(eq(user.organizationId, organization.id))),
    ),
  )
  // Un jour dépasse largement la durée de tous ces compteurs et blocages.
  await db.delete(signInAttempt).where(lt(signInAttempt.windowStart, yesterday))
  await db.delete(emailQuota).where(lt(emailQuota.windowStart, yesterday))
  await db.delete(rateLimit).where(lt(rateLimit.lastRequest, Date.now() - DAY))
}

/** Lance le ménage tout de suite, puis chaque jour. Renvoie de quoi l'arrêter. */
export function startDailyPurge(db: Database, onError: (error: unknown) => void): () => void {
  const run = () => void purgeExpired(db).catch(onError)
  run()
  const timer = setInterval(run, DAY)
  timer.unref()
  return () => clearInterval(timer)
}
