import { and, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from './database.ts'
import { joinRegissia } from './organizations.ts'
import { role, roleClaim, user, userRole } from './schema.ts'
import { recordEvent } from './security-event.ts'

// Les rôles, leurs claims et leur attribution sont en base. Le code ne connaît
// que les droits qu'il vérifie, écrits « FONCTIONNALITÉ:CLAIM ».
export type Feature = 'WORKSPACE' | 'AGENT' | 'ACCOUNT'
export type Claim = 'READ' | 'WRITE' | 'CREATE' | 'DELETE' | 'EXPORT' | 'IMPORT'
export type Permission = `${Feature}:${Claim}`

export const SUPER_ADMIN = 'SUPER_ADMIN'

/** Tous les droits d'une personne. SUPER_ADMIN a les claims de tous les rôles, même futurs. */
export async function claimsOf(db: Pick<Database, 'selectDistinct'>, userId: string): Promise<string[]> {
  const permission = sql<string>`${role.feature} || ':' || ${roleClaim.claim}`
  const rows = await db
    .selectDistinct({ permission })
    .from(userRole)
    .innerJoin(role, sql`${role.name} = ${userRole.role} or ${userRole.role} = ${SUPER_ADMIN}`)
    .innerJoin(roleClaim, eq(roleClaim.role, role.name))
    .where(and(eq(userRole.userId, userId), sql`${role.feature} is not null`))
    .orderBy(permission)
  return rows.map((row) => row.permission)
}

export async function giveDefaultRoles(
  db: Pick<Database, 'select' | 'insert'>,
  userId: string,
  given: typeof role.isDefault | typeof role.isInvitedDefault = role.isDefault,
): Promise<void> {
  const defaults = await db.select({ name: role.name }).from(role).where(eq(given, true))
  if (defaults.length === 0) return
  await db.insert(userRole).values(defaults.map(({ name }) => ({ userId, role: name })))
}

export type RoleDetails = { name: string; label: string; feature: string | null; claims: string[] }

export async function listRoles(db: Pick<Database, 'select'>): Promise<RoleDetails[]> {
  return db
    .select({
      name: role.name,
      label: role.label,
      feature: role.feature,
      claims: sql<string[]>`array_remove(array_agg(${roleClaim.claim} order by ${roleClaim.claim}), null)`,
    })
    .from(role)
    .leftJoin(roleClaim, eq(roleClaim.role, role.name))
    .groupBy(role.name)
    .orderBy(sql`${role.feature} nulls last`, role.name)
}

/** On ne peut donner ou retirer que des droits que l'on possède soi-même. */
export function canAssign(details: RoleDetails, actorRoles: string[], actorClaims: string[]): boolean {
  if (actorRoles.includes(SUPER_ADMIN)) return true
  if (details.name === SUPER_ADMIN) return false
  return details.claims.every((claim) => actorClaims.includes(`${details.feature}:${claim}`))
}

export async function rolesOf(db: Pick<Database, 'select'>, userId: string): Promise<string[]> {
  const rows = await db.select({ role: userRole.role }).from(userRole).where(eq(userRole.userId, userId))
  return rows.map((row) => row.role)
}

export type ChangeResult = 'ok' | 'forbidden' | 'unknown_role' | 'not_found'

/**
 * Remplace les rôles d'un compte, au nom de la personne `actorId`. Un compte
 * d'une autre organisation est « introuvable », sauf pour un SUPER_ADMIN.
 */
export async function changeRoles(
  db: Database,
  actorId: string,
  userId: string,
  wanted: string[],
): Promise<ChangeResult> {
  // Personne ne change ses propres rôles : il reste ainsi toujours un SUPER_ADMIN.
  if (actorId === userId) return 'forbidden'

  return db.transaction(async (tx) => {
    // Bloque les deux comptes, toujours dans le même ordre, puis relit les droits :
    // deux SUPER_ADMIN ne peuvent pas se retirer ce rôle l'un à l'autre en même temps.
    const locked = await tx
      .select({ id: user.id, organizationId: user.organizationId })
      .from(user)
      .where(inArray(user.id, [actorId, userId]))
      .orderBy(user.id)
      .for('update')

    const actorRoles = await rolesOf(tx, actorId)
    const actorClaims = await claimsOf(tx, actorId)
    if (!actorClaims.includes('ACCOUNT:WRITE' satisfies Permission)) return 'forbidden'
    const actor = locked.find((row) => row.id === actorId)
    const target = locked.find((row) => row.id === userId)
    const sameTenant = target?.organizationId === actor?.organizationId
    if (!target || (!sameTenant && !actorRoles.includes(SUPER_ADMIN))) return 'not_found'

    const known = await listRoles(tx)
    if (wanted.some((name) => !known.some((details) => details.name === name))) return 'unknown_role'

    const current = await rolesOf(tx, userId)
    if (current.includes(SUPER_ADMIN) && !actorRoles.includes(SUPER_ADMIN)) return 'forbidden'

    const changed = known.filter(({ name }) => wanted.includes(name) !== current.includes(name))
    if (changed.length === 0) return 'ok'
    if (!changed.every((details) => canAssign(details, actorRoles, actorClaims))) return 'forbidden'

    const names = changed.map(({ name }) => name)
    const added = names.filter((name) => wanted.includes(name))
    const removed = names.filter((name) => current.includes(name))
    if (removed.length > 0) {
      await tx.delete(userRole).where(and(eq(userRole.userId, userId), inArray(userRole.role, removed)))
    }
    if (added.length > 0) {
      await tx.insert(userRole).values(added.map((name) => ({ userId, role: name })))
    }
    await recordEvent(tx, userId, 'roles_changed', { actorId })
    return 'ok'
  })
}

/**
 * Désigne le SUPER_ADMIN du tenant « regissia ». Réservé à la commande lancée
 * sur le serveur. L'adresse doit être confirmée.
 */
export async function makeSuperAdmin(
  db: Database,
  email: string,
): Promise<'ok' | 'not_found' | 'tenant_taken'> {
  const [owner] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.email, email.trim().toLowerCase()), eq(user.emailVerified, true)))
  if (!owner) return 'not_found'

  return db.transaction(async (tx) => {
    if (!(await joinRegissia(tx, owner.id))) return 'tenant_taken'
    const added = await tx
      .insert(userRole)
      .values({ userId: owner.id, role: SUPER_ADMIN })
      .onConflictDoNothing()
      .returning()
    if (added.length > 0) await recordEvent(tx, owner.id, 'roles_changed', {})
    return 'ok'
  })
}
