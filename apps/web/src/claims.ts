export const ADMIN = 'ADMIN'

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
