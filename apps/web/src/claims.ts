import type { User } from './session.tsx'

export const ADMIN = 'ADMIN'

/** Rôle ADMIN, ou choix entre toutes les organisations, réservé à SUPER_ADMIN. */
export const isAdmin = ({ roles, organizations }: User) =>
  organizations !== undefined || roles.some(({ name }) => name === ADMIN)

const claimLabels: Record<string, string> = {
  READ: 'Consulter',
  WRITE: 'Modifier',
  CREATE: 'Créer',
  DELETE: 'Supprimer',
  EXPORT: 'Exporter',
  IMPORT: 'Importer',
}
const claimOrder = Object.keys(claimLabels)
const rank = (claim: string) => (claimOrder.indexOf(claim) + 1 || claimOrder.length + 1)

export const claimLabel = (claim: string) => claimLabels[claim] ?? claim

/** Consulter d'abord, Importer à la fin, et les claims inconnus après. */
export const inOrder = (claims: string[]) =>
  [...claims].sort((a, b) => rank(a) - rank(b))
