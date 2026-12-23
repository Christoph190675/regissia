import { useCallback, useEffect, useState } from 'react'
import { failureText, send, UNAVAILABLE } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'
import { useSession } from '../session.tsx'

type Role = { name: string; label: string; claims: string[]; assignable: boolean }
type Account = {
  id: string
  name: string
  email: string
  organization: string
  roles: string[]
  editable: boolean
}
type Listing = { roles: Role[]; accounts: Account[]; more: boolean }

const claimLabels: Record<string, string> = {
  READ: 'consulter',
  WRITE: 'modifier',
  CREATE: 'créer',
  DELETE: 'supprimer',
  EXPORT: 'exporter',
  IMPORT: 'importer',
}

function describe({ name, claims }: Role): string {
  if (name === 'SUPER_ADMIN') return 'Tous les rôles et tous leurs droits'
  return claims.map((claim) => claimLabels[claim] ?? claim).join(', ') || 'Aucun droit'
}

export function AccountsPage() {
  const { reload } = useSession()
  const [listing, setListing] = useState<Listing>()
  const [failed, setFailed] = useState(false)

  const load = useCallback(
    async (search: string) => {
      try {
        const response = await fetch(`/api/accounts?${new URLSearchParams({ search })}`)
        // Session fermée ou rôle retiré entre-temps : la page change d'elle-même.
        if (response.status === 401 || response.status === 403) return await reload()
        if (!response.ok) return setFailed(true)
        setListing((await response.json()) as Listing)
        setFailed(false)
      } catch {
        setFailed(true)
      }
    },
    [reload],
  )

  useEffect(() => {
    void load('')
  }, [load])

  return (
    <PageCard title="Comptes utilisateurs">
      <SubmitForm
        submitLabel="Rechercher"
        sendingLabel="Recherche…"
        onSubmit={async (data) => {
          await load(String(data.get('search')))
          return undefined
        }}
      >
        <Field label="Nom ou e-mail" name="search" type="search" maxLength={254} />
      </SubmitForm>
      <div className="section" aria-live="polite">
        {failed && <p className="notice notice-error">{UNAVAILABLE}</p>}
        {!failed && listing?.accounts.length === 0 && <p>Aucun compte trouvé.</p>}
        {!failed &&
          listing?.accounts.map((account) => (
            <AccountDetails key={account.id} account={account} roles={listing.roles} />
          ))}
        {!failed && listing?.more && (
          <p className="hint">Seuls les 50 premiers comptes sont affichés. Précisez votre recherche.</p>
        )}
      </div>
    </PageCard>
  )
}

function AccountDetails({ account, roles }: { account: Account; roles: Role[] }) {
  const { reload } = useSession()

  async function submit(data: FormData) {
    // Une case verrouillée n'est pas envoyée par le formulaire : on garde sa valeur.
    const wanted = roles.filter(({ name, assignable }) =>
      assignable ? data.has(name) : account.roles.includes(name),
    )
    const result = await send('PUT', `/api/accounts/${account.id}/roles`, {
      roles: wanted.map(({ name }) => name),
    })
    if (result === 'signed_out') {
      await reload()
      return undefined
    }
    if (result !== 'ok') return { ok: false, text: failureText(result) }
    return { ok: true, text: 'Les rôles sont enregistrés.' }
  }

  const fields = (
    <fieldset className="roles">
      <legend>Rôles</legend>
      {roles.map((role) => (
        <label key={role.name} className="role">
          <input
            type="checkbox"
            name={role.name}
            defaultChecked={account.roles.includes(role.name)}
            disabled={!account.editable || !role.assignable}
          />
          <span>
            {role.label}
            <span className="hint">{describe(role)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )

  return (
    <details className="account">
      <summary>
        {account.name}
        <span className="hint">{account.email}</span>
        <span className="hint">{account.organization}</span>
      </summary>
      {account.editable ? (
        <SubmitForm submitLabel="Enregistrer les rôles" sendingLabel="Enregistrement…" onSubmit={submit}>
          {fields}
        </SubmitForm>
      ) : (
        <>
          {fields}
          <p className="hint">Vous ne pouvez pas changer les rôles de ce compte.</p>
        </>
      )}
    </details>
  )
}
