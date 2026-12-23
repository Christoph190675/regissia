import { useOrganization, useSession, type Organization } from '../session.tsx'

/** Change l'organisation affichée. Une fin d'id distingue celles qui portent le même nom. */
export function OrganizationSelect({ organizations }: { organizations: Organization[] }) {
  const { switchOrganization } = useSession()
  const { id: current } = useOrganization()
  const key = (name: string) => name.trim().toLowerCase()
  const count = new Map<string, number>()
  for (const { name } of organizations) count.set(key(name), (count.get(key(name)) ?? 0) + 1)

  return (
    <select
      className="organization-select"
      aria-label="Organisation affichée"
      value={current}
      onChange={(event) => switchOrganization(event.target.value)}
    >
      {organizations.map(({ id, name }) => (
        <option key={id} value={id}>
          {count.get(key(name))! > 1 ? `${name} (…${id.slice(-8)})` : name}
        </option>
      ))}
    </select>
  )
}
