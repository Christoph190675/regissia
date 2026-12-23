import type { Organization } from '../session.tsx'

/** Nom et id : deux organisations peuvent porter le même nom, l'id les distingue. */
export function OrganizationLabel({ organization }: { organization: Organization }) {
  return (
    <span className="hint organization">
      Organisation : {organization.name}
      <br />
      Id : {organization.id}
    </span>
  )
}
