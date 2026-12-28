import { eq, ne } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import type { Database } from '../src/database.ts'
import * as schema from '../src/schema.ts'

export type Account = { id: string; organizationId: string; cookie: string }
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** Vide la base entre deux tests, sans toucher aux rôles. */
export async function clearDatabase(db: Database) {
  for (const table of [schema.user, schema.securityEvent, schema.rateLimit, schema.emailQuota]) {
    await db.delete(table)
  }
  await db.delete(schema.organization).where(ne(schema.organization.name, 'Regissia'))
}

/** Comptes et demandes pour les tests des assistants, des connecteurs et des travaux. */
export function createTeam(app: () => FastifyInstance, db: Database) {
  const password = 'une phrase assez longue'
  let visitor = 0
  const headers = (cookie: string, organizationId?: string) => ({
    'x-forwarded-for': `192.0.2.${++visitor % 250}`,
    cookie,
    ...(organizationId && { 'x-organization-id': organizationId }),
  })

  /** Personne ADMIN de sa propre organisation. */
  async function createAccount(name: string): Promise<Account> {
    const email = `${name}@example.com`
    const post = (path: string, payload: object) =>
      app().inject({ method: 'POST', url: `/api/account/${path}`, payload, headers: headers('') })
    await post('sign-up', { name, organizationName: 'Fleurs', email, password, acceptTerms: true })
    const [row] = await db
      .update(schema.user)
      .set({ emailVerified: true })
      .where(eq(schema.user.email, email))
      .returning()
    const response = await post('sign-in', { email, password })
    const cookie = String(response.headers['set-cookie']).split(';')[0]!
    return { id: row!.id, organizationId: row!.organizationId, cookie }
  }

  /** Remplace les droits d'un compte par ces claims sur les assistants, sans ADMIN. */
  async function restrict(account: Account, claims: string[], leader?: Account) {
    if (leader) {
      const { organizationId } = leader
      await db.update(schema.user).set({ organizationId }).where(eq(schema.user.id, account.id))
    }
    await db.delete(schema.userRole).where(eq(schema.userRole.userId, account.id))
    if (claims.length === 0) return
    await db.insert(schema.userRole).values({ userId: account.id, role: 'ASSISTANT' })
    await db
      .insert(schema.userRoleClaim)
      .values(claims.map((claim) => ({ userId: account.id, role: 'ASSISTANT', claim })))
  }

  async function call(account: { cookie: string }, method: Method, url: string, payload?: object, organizationId?: string) {
    const response = await app().inject({
      method,
      url: `/api${url}`,
      headers: headers(account.cookie, organizationId),
      ...(payload && { payload }),
    })
    return { code: response.statusCode, body: response.json() }
  }

  /** Code et statut seulement, pour vérifier un refus. */
  async function status(...args: Parameters<typeof call>) {
    const { code, body } = await call(...args)
    return [code, body.status]
  }

  async function addSpace(account: Account, name = 'Clients', identity = 'Une fleuriste') {
    const answers = { identity, audience: 'Des mariés', priority: 'Répondre vite' }
    const payload = { name, parentId: null, context: { answers, instructions: null } }
    await call(account, 'POST', '/workspaces', payload)
    const { body } = await call(account, 'GET', '/workspaces')
    return (body.workspaces as { id: string; name: string }[]).find((row) => row.name === name)!.id
  }

  const addCompetence = async (account: Account, texts: object = chiffrage) =>
    (await call(account, 'POST', '/competences', texts)).body.id as string

  return { headers, createAccount, restrict, call, status, addSpace, addCompetence }
}

export const relance = {
  name: 'Relance de facture',
  description: 'Quand une facture n’est pas payée',
  activity: 'Écrire un rappel poli',
  audience: 'Le client en retard',
  checks: 'Le montant et la date',
  limits: 'Aucune menace',
}
export const chiffrage = {
  name: 'Chiffrage',
  description: 'Quand un client demande un prix',
  activity: 'Préparer un devis',
  audience: 'De futurs mariés',
  checks: 'Le total est juste',
  limits: 'Aucun prix inventé',
}
export const devis = {
  name: 'Devis de mariage',
  description: 'Prépare les devis',
  connectorId: null as string | null,
  competenceIds: [] as string[],
}
