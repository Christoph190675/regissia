import { and, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm'
import type { Database } from './database.ts'
import { joinRegissia } from './organizations.ts'
import { organization, role, roleClaim, user, userRole, userRoleClaim } from './schema.ts'
import { recordEvent } from './security-event.ts'

// Les rôles, leurs claims et leur attribution sont en base. Le code ne connaît
// que les droits qu'il vérifie, écrits « FONCTIONNALITÉ:CLAIM ».
export type Feature = 'WORKSPACE' | 'ASSISTANT' | 'ACCOUNT'
export type Claim = 'READ' | 'WRITE' | 'CREATE' | 'DELETE' | 'EXPORT' | 'IMPORT'
export type Permission = `${Feature}:${Claim}`

/** Tous les droits dans toutes les organisations. Jamais montré ni proposé par l'application. */
export const SUPER_ADMIN = 'SUPER_ADMIN'
/** Tous les droits, mais seulement dans son organisation. Lui seul distribue les droits. */
export const ADMIN = 'ADMIN'

type Reader = Pick<Database, 'select' | 'selectDistinct' | '$count'>

/** Droits d'une personne. ADMIN et SUPER_ADMIN ont les claims de tous les rôles, même futurs. */
export async function claimsOf(db: Reader, userId: string): Promise<string[]> {
  const roles = await rolesOf(db, userId)
  const everything = roles.includes(ADMIN) || roles.includes(SUPER_ADMIN)
  const permission = sql<string>`${role.feature} || ':' || ${roleClaim.claim}`
  const granted = and(
    eq(userRoleClaim.role, roleClaim.role),
    eq(userRoleClaim.claim, roleClaim.claim),
    eq(userRoleClaim.userId, userId),
  )
  const rows = await db
    .selectDistinct({ permission })
    .from(roleClaim)
    .innerJoin(role, eq(role.name, roleClaim.role))
    .leftJoin(userRoleClaim, granted)
    .where(and(isNotNull(role.feature), everything ? undefined : isNotNull(userRoleClaim.userId)))
    .orderBy(permission)
  return rows.map((row) => row.permission)
}

export const isAdmin = (roles: string[]) => roles.includes(ADMIN) || roles.includes(SUPER_ADMIN)

/** Donne les rôles prévus par la table `role`, avec tous leurs claims. */
export async function giveDefaultRoles(db: Pick<Database, 'select' | 'insert'>, userId: string): Promise<void> {
  const defaults = await db.select({ name: role.name }).from(role).where(eq(role.isDefault, true))
  if (defaults.length === 0) return
  const names = defaults.map(({ name }) => name)
  await db.insert(userRole).values(names.map((name) => ({ userId, role: name })))
  const claims = await db.select().from(roleClaim).where(inArray(roleClaim.role, names))
  if (claims.length > 0) await db.insert(userRoleClaim).values(claims.map((row) => ({ userId, ...row })))
}

export type RoleDetails = { name: string; label: string; feature: string | null; claims: string[] }

/** Rôles que l'on peut attribuer, avec les claims possibles. SUPER_ADMIN n'en fait pas partie. */
export async function listRoles(db: Reader): Promise<RoleDetails[]> {
  return db
    .select({
      name: role.name,
      label: role.label,
      feature: role.feature,
      claims: sql<string[]>`array_remove(array_agg(${roleClaim.claim} order by ${roleClaim.claim}), null)`,
    })
    .from(role)
    .leftJoin(roleClaim, eq(roleClaim.role, role.name))
    .where(ne(role.name, SUPER_ADMIN))
    .groupBy(role.name)
    .orderBy(sql`${role.feature} nulls first`, role.name)
}

export async function rolesOf(db: Pick<Database, 'select'>, userId: string): Promise<string[]> {
  const rows = await db.select({ role: userRole.role }).from(userRole).where(eq(userRole.userId, userId))
  return rows.map((row) => row.role)
}

/**
 * Rôles et claims dont une personne dispose réellement, à lui montrer. Un SUPER_ADMIN
 * voit donc tous les claims, sans que ce rôle soit nommé.
 */
export async function rightsOf(db: Reader, userId: string, permissions: string[]) {
  const held = await rolesOf(db, userId)
  return (await listRoles(db))
    .map(({ name, label, feature, claims }) => ({
      name,
      label,
      claims: claims.filter((claim) => permissions.includes(`${feature}:${claim}`)),
    }))
    .filter(({ name, claims }) => claims.length > 0 || (name === ADMIN && held.includes(ADMIN)))
}

/** Vrai si le départ de ce compte laisserait d'autres membres sans aucun ADMIN. */
export async function isLastAdmin(db: Reader, userId: string): Promise<boolean> {
  if (!(await rolesOf(db, userId)).includes(ADMIN)) return false
  const others = await db
    .select({ role: userRole.role })
    .from(user)
    .leftJoin(userRole, and(eq(userRole.userId, user.id), eq(userRole.role, ADMIN)))
    .where(
      and(
        ne(user.id, userId),
        inArray(
          user.organizationId,
          db.select({ id: user.organizationId }).from(user).where(eq(user.id, userId)),
        ),
      ),
    )
  return others.length > 0 && others.every((row) => row.role === null)
}

export type Grant = { name: string; claims: string[] }
export type ChangeResult = 'ok' | 'forbidden' | 'unknown_role' | 'not_found' | 'last_admin'

/**
 * Remplace les rôles et les claims d'un compte, au nom de la personne `actorId`,
 * qui doit être ADMIN de la même organisation ou SUPER_ADMIN. Un compte d'une
 * autre organisation est « introuvable ».
 */
export async function changeRoles(
  db: Database,
  actorId: string,
  userId: string,
  wanted: Grant[],
): Promise<ChangeResult> {
  if (actorId === userId) return 'forbidden'

  return db.transaction(async (tx) => {
    // Bloque les deux comptes, toujours dans le même ordre, puis relit les droits :
    // deux ADMIN ne peuvent pas se retirer ce rôle l'un à l'autre en même temps.
    const locked = await tx
      .select({ id: user.id, organizationId: user.organizationId })
      .from(user)
      .where(inArray(user.id, [actorId, userId]))
      .orderBy(user.id)
      .for('update')

    const actorRoles = await rolesOf(tx, actorId)
    const superAdmin = actorRoles.includes(SUPER_ADMIN)
    if (!superAdmin && !actorRoles.includes(ADMIN)) return 'forbidden'
    const actor = locked.find((row) => row.id === actorId)
    const target = locked.find((row) => row.id === userId)
    const sameTenant = target?.organizationId === actor?.organizationId
    if (!target || (!sameTenant && !superAdmin)) return 'not_found'
    // Un SUPER_ADMIN ne se modifie qu'à la main, sur le serveur.
    if ((await rolesOf(tx, userId)).includes(SUPER_ADMIN)) return 'forbidden'

    const known = new Map((await listRoles(tx)).map((details) => [details.name, details]))
    const valid = wanted.every(({ name, claims }) =>
      claims.every((claim) => known.get(name)?.claims.includes(claim)) && known.has(name),
    )
    if (!valid || new Set(wanted.map(({ name }) => name)).size < wanted.length) return 'unknown_role'

    // Un seul changement à la fois par organisation, pour compter ses ADMIN sans erreur.
    await tx
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, target.organizationId))
      .for('update')
    const staysAdmin = wanted.some(({ name }) => name === ADMIN)
    if (!staysAdmin && (await isLastAdmin(tx, userId))) return 'last_admin'

    // Un rôle sans aucun claim ne donne rien : il n'est pas gardé. ADMIN n'en a pas besoin.
    const kept = wanted.filter(({ name, claims }) => name === ADMIN || claims.length > 0)
    await tx.delete(userRole).where(eq(userRole.userId, userId))
    if (kept.length > 0) {
      await tx.insert(userRole).values(kept.map(({ name }) => ({ userId, role: name })))
    }
    const claims = kept.flatMap(({ name, claims }) =>
      [...new Set(claims)].map((claim) => ({ userId, role: name, claim })),
    )
    if (claims.length > 0) await tx.insert(userRoleClaim).values(claims)
    await recordEvent(tx, userId, 'roles_changed', { actorId })
    return 'ok'
  })
}

/**
 * Désigne le SUPER_ADMIN du tenant « Regissia ». Réservé à la commande lancée
 * sur le serveur. L'adresse doit être confirmée.
 */
export async function makeSuperAdmin(
  db: Database,
  email: string,
): Promise<'ok' | 'not_found' | 'tenant_taken' | 'last_admin'> {
  const [owner] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.email, email.trim().toLowerCase()), eq(user.emailVerified, true)))
  if (!owner) return 'not_found'

  return db.transaction(async (tx) => {
    // Le compte quitte son organisation, qui doit garder un ADMIN si elle a d'autres membres.
    if (await isLastAdmin(tx, owner.id)) return 'last_admin'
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
