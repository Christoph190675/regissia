import { eq, sql } from 'drizzle-orm'
import type { Database } from './database.ts'
import { organization, user } from './schema.ts'

/** Tenant de Regissia, créé par une migration et réservé au compte SUPER_ADMIN. */
const RESERVED_NAME = 'regissia'

/** Vrai aussi pour « REGISSIA » ou pour des lettres pleine largeur, qui y ressemblent. */
export function isReservedName(name: string): boolean {
  return name.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '').toLowerCase() === RESERVED_NAME
}

export async function createOrganization(db: Database, name: unknown): Promise<string> {
  if (typeof name !== 'string' || !name || isReservedName(name)) {
    throw new Error('Nom d’organisation absent ou réservé')
  }
  const [created] = await db.insert(organization).values({ name }).returning({ id: organization.id })
  return created!.id
}

/** Toutes les organisations : à ne renvoyer qu'à un SUPER_ADMIN. */
export async function listOrganizations(db: Pick<Database, 'select'>) {
  return db
    .select({ id: organization.id, name: organization.name })
    .from(organization)
    .orderBy(sql`lower(${organization.name})`, organization.id)
}

export async function findOrganization(db: Pick<Database, 'select'>, id: string) {
  const [found] = await db
    .select({ id: organization.id, name: organization.name })
    .from(organization)
    .where(eq(organization.id, id))
  return found
}

export async function organizationOf(db: Pick<Database, 'select'>, userId: string) {
  const [found] = await db
    .select({ id: organization.id, name: organization.name })
    .from(user)
    .innerJoin(organization, eq(organization.id, user.organizationId))
    .where(eq(user.id, userId))
  return found
}

/**
 * Rattache un compte au tenant « Regissia », qui n'accepte qu'un seul compte.
 * Son ancienne organisation, devenue vide, est effacée par un déclencheur.
 */
export async function joinRegissia(
  db: Pick<Database, 'select' | 'update'>,
  userId: string,
): Promise<boolean> {
  const [regissia] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(sql`lower(${organization.name}) = ${RESERVED_NAME}`)
    .for('update')
  if (!regissia) throw new Error('Tenant « Regissia » absent : lancez « npm run migrate ».')

  const members = await db.select({ id: user.id }).from(user).where(eq(user.organizationId, regissia.id))
  if (members.some(({ id }) => id !== userId)) return false
  await db.update(user).set({ organizationId: regissia.id }).where(eq(user.id, userId))
  return true
}
