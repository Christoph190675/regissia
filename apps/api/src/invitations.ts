import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, sql } from 'drizzle-orm'
import { TERMS_VERSION } from './auth.ts'
import type { Database } from './database.ts'
import { hashPassword } from './password.ts'
import { giveDefaultRoles } from './roles.ts'
import { account, invitation, organization, role, user } from './schema.ts'
import { recordEvent } from './security-event.ts'

const LIFETIME = 7 * 24 * 3_600_000

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const stillValid = (token: string) =>
  and(eq(invitation.tokenHash, hashToken(token)), gt(invitation.expiresAt, sql`now()`))

/** Crée une invitation et renvoie son jeton. Elle remplace celle déjà envoyée à cette adresse. */
export async function createInvitation(db: Database, organizationId: string, email: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  const values = { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LIFETIME) }
  await db
    .insert(invitation)
    .values({ organizationId, email, ...values })
    .onConflictDoUpdate({
      target: [invitation.organizationId, invitation.email],
      set: { ...values, createdAt: new Date() },
    })
  return token
}

export async function listInvitations(db: Database, organizationId: string) {
  return db
    .select({ id: invitation.id, email: invitation.email, expiresAt: invitation.expiresAt })
    .from(invitation)
    .where(and(eq(invitation.organizationId, organizationId), gt(invitation.expiresAt, sql`now()`)))
    .orderBy(invitation.email)
}

export async function cancelInvitation(db: Database, organizationId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(invitation)
    .where(and(eq(invitation.id, id), eq(invitation.organizationId, organizationId)))
    .returning({ id: invitation.id })
  return deleted.length > 0
}

export async function findInvitation(db: Database, token: string) {
  const [found] = await db
    .select({ email: invitation.email, organization: organization.name })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .where(stillValid(token))
  return found
}

export type AcceptResult = 'ok' | 'invalid_link' | 'account_exists'

/**
 * Crée le compte dans l'organisation qui invite. Le lien reçu prouve que l'adresse
 * appartient à cette personne : elle est donc confirmée d'emblée.
 */
export async function acceptInvitation(
  db: Database,
  input: { token: string; name: string; password: string },
  visitor: { ipAddress: string; userAgent: string | null },
): Promise<AcceptResult> {
  // Calcul long, à faire avant d'ouvrir la transaction.
  const password = await hashPassword(input.password)

  return db.transaction(async (tx) => {
    // La suppression rend le lien inutilisable, même ouvert deux fois en même temps.
    const [used] = await tx.delete(invitation).where(stillValid(input.token)).returning()
    if (!used) return 'invalid_link'

    // Une inscription jamais confirmée est remplacée, comme dans accounts.ts.
    await tx.delete(user).where(and(eq(user.email, used.email), eq(user.emailVerified, false)))
    const [created] = await tx
      .insert(user)
      .values({
        organizationId: used.organizationId,
        name: input.name,
        email: used.email,
        emailVerified: true,
        termsVersion: TERMS_VERSION,
        termsAcceptedAt: new Date(),
      })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id })
    if (!created) return 'account_exists'

    // Même forme que les comptes créés par Better Auth, qui gère ensuite la connexion.
    await tx
      .insert(account)
      .values({ userId: created.id, providerId: 'credential', accountId: created.id, password })
    await giveDefaultRoles(tx, created.id, role.isInvitedDefault)
    await recordEvent(tx, created.id, 'sign_up', visitor)
    return 'ok'
  })
}
