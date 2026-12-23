import { useCallback, useEffect, useState } from 'react'
import { failureText, INVALID_EMAIL, looksLikeEmail, send, UNAVAILABLE } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { OrganizationLabel } from '../components/OrganizationLabel.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'
import { useSession, type Organization } from '../session.tsx'

type Role = { name: string; label: string; claims: string[]; assignable: boolean }
type Account = {
  id: string
  name: string
  email: string
  organization: Organization
  roles: string[]
  editable: boolean
}
type Invitation = { id: string; email: string; expiresAt: string }
type Listing = {
  roles: Role[]
  accounts: Account[]
  more: boolean
  canInvite: boolean
  invitations: Invitation[]
}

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
  const [search, setSearch] = useState('')

  const load = useCallback(
    async () => {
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
    [reload, search],
  )

  useEffect(() => {
    void load()
  }, [load])

  return (
    <PageCard title="Comptes utilisateurs">
      <SubmitForm
        submitLabel="Rechercher"
        sendingLabel="Recherche…"
        onSubmit={async (data) => {
          const wanted = String(data.get('search')).trim()
          // Changer la recherche relance le chargement. La même la relance ici.
          if (wanted === search) await load()
          else setSearch(wanted)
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
      {listing && (listing.canInvite || listing.invitations.length > 0) && (
        <Invitations listing={listing} onChange={load} />
      )}
    </PageCard>
  )
}

function Invitations({ listing, onChange }: { listing: Listing; onChange: () => Promise<void> }) {
  const [error, setError] = useState<string>()
  const [failure, setFailure] = useState<string>()

  async function invite(data: FormData, form: HTMLFormElement) {
    const email = String(data.get('email')).trim()
    const valid = looksLikeEmail(email)
    setError(valid ? undefined : INVALID_EMAIL)
    if (!valid) return undefined
    const result = await send('POST', '/api/invitations', { email })
    if (result === 'already_member') {
      setError('Cette personne fait déjà partie de votre organisation.')
      return undefined
    }
    if (result !== 'ok') return { ok: false, text: failureText(result) }
    form.reset()
    await onChange()
    return { ok: true, text: `Un e-mail vient de partir vers ${email}.` }
  }

  async function cancel(id: string) {
    const result = await send('DELETE', `/api/invitations/${id}`)
    setFailure(result === 'ok' || result === 'not_found' ? undefined : failureText(result))
    await onChange()
  }

  return (
    <section className="section">
      <h2>Ajouter un compte</h2>
      {listing.canInvite && (
        <SubmitForm submitLabel="Envoyer le lien" sendingLabel="Envoi en cours…" onSubmit={invite}>
          <Field
            label="E-mail de la personne"
            name="email"
            type="email"
            autoComplete="off"
            maxLength={254}
            hint="Elle recevra un lien valable 7 jours pour activer son compte dans votre organisation. Une adresse qui a déjà un compte Regissia ne peut pas être ajoutée."
            error={error}
          />
        </SubmitForm>
      )}
      {failure && (
        <p className="notice notice-error" role="alert">
          {failure}
        </p>
      )}
      {listing.invitations.length > 0 && (
        <>
          <h3>En attente</h3>
          <ul className="invitations">
            {listing.invitations.map(({ id, email, expiresAt }) => (
              <li key={id}>
                <span>
                  {email}
                  <span className="hint">Jusqu’au {new Date(expiresAt).toLocaleDateString('fr-FR')}</span>
                </span>
                {listing.canInvite && (
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`Annuler l’ajout de ${email}`}
                    onClick={() => void cancel(id)}
                  >
                    Annuler
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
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
        <OrganizationLabel organization={account.organization} />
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
