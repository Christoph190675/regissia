import type { Database } from './database.ts'
import { securityEvent } from './schema.ts'

export type SecurityEventType =
  | 'sign_up'
  | 'email_verified'
  | 'sign_in'
  | 'sign_in_blocked'
  | 'sign_out'
  | 'password_reset'
  | 'password_changed'

type Visitor = { ipAddress: string | null; userAgent: string | null }

/** Ajoute une ligne au journal de sécurité. N'y mettre ni mot de passe, ni jeton. */
export async function recordEvent(
  db: Database,
  userId: string,
  type: SecurityEventType,
  visitor: Visitor,
): Promise<void> {
  await db.insert(securityEvent).values({ userId, type, ...visitor })
}
