import { useCallback, useEffect, useState } from 'react'
import { failureText, INVALID_EMAIL, looksLikeEmail, send, UNAVAILABLE } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { OrganizationLabel } from '../components/OrganizationLabel.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'
import { useSession, type Organization } from '../session.tsx'

type Role = { name: string; label: string; claims: string[] }
type Grant = { name: string; claims: string[] }
type Account = {
  id: string
  name: string
  email: string
  organization: Organization
  roles: Grant[]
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

const ADMIN = 'ADMIN'

const claimLabels: Record<string, string> = {
  READ: 'Consulter',
  WRITE: 'Modifier',
  CREATE: 'Créer',
  DELETE: 'Supprimer',
  EXPORT: 'Exporter',
  IMPORT: 'Importer',
}
const claimOrder = Object.keys(claimLabels)
const inOrder = (claims: string[]) =>
  [...claims].sort((a, b) => claimOrder.indexOf(a) - claimOrder.indexOf(b))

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
            <AccountDetails key={account.id} account={account} roles={listing.roles} onSaved={load} />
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
            hint="Elle recevra un lien valable 7 jours pour activer son compte. Un administrateur lui donnera ensuite ses droits. Une adresse qui a déjà un compte Regissia ne peut pas être ajoutée."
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

type AccountDetailsProps = { account: Account; roles: Role[]; onSaved: () => Promise<void> }

function AccountDetails({ account, roles, onSaved }: AccountDetailsProps) {
  const { reload } = useSession()
  // Claims cochés pour chaque rôle. ADMIN n'en a pas : sa présence suffit.
  const [granted, setGranted] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(account.roles.map(({ name, claims }) => [name, claims])),
  )
  const isAdmin = ADMIN in granted
  const change = (name: string, claims: string[]) => setGranted({ ...granted, [name]: claims })

  function toggleAdmin() {
    const { [ADMIN]: removed, ...others } = granted
    setGranted(removed ? others : { ...granted, [ADMIN]: [] })
  }

  async function submit() {
    const result = await send('PUT', `/api/accounts/${account.id}/roles`, {
      roles: Object.entries(granted).map(([name, claims]) => ({ name, claims })),
    })
    if (result === 'signed_out') {
      await reload()
      return undefined
    }
    if (result !== 'ok') return { ok: false, text: failureText(result) }
    await onSaved()
    return { ok: true, text: 'Les droits sont enregistrés.' }
  }

  const fields = (
    <>
      {roles
        .filter(({ name }) => name === ADMIN)
        .map(({ name, label }) => (
          <label key={name} className="claim">
            <input type="checkbox" checked={isAdmin} disabled={!account.editable} onChange={toggleAdmin} />
            <span>
              {label}
              <span className="hint">Tous les droits dans son organisation</span>
            </span>
          </label>
        ))}
      {!isAdmin &&
        roles
          .filter(({ name }) => name !== ADMIN)
          .map((role) => (
            <RoleClaims
              key={role.name}
              role={role}
              granted={granted[role.name] ?? []}
              editable={account.editable}
              onChange={(claims) => change(role.name, claims)}
            />
          ))}
    </>
  )

  return (
    <details className="account">
      <summary>
        {account.name}
        {account.roles.length === 0 && <span className="badge">Sans droits</span>}
        <span className="hint">{account.email}</span>
        <OrganizationLabel organization={account.organization} />
      </summary>
      {account.editable ? (
        <SubmitForm submitLabel="Enregistrer les droits" sendingLabel="Enregistrement…" onSubmit={submit}>
          {fields}
        </SubmitForm>
      ) : (
        <>
          {fields}
          <p className="hint">Vous ne pouvez pas changer les droits de ce compte.</p>
        </>
      )}
    </details>
  )
}

type RoleClaimsProps = {
  role: Role
  granted: string[]
  editable: boolean
  onChange: (claims: string[]) => void
}

function RoleClaims({ role, granted, editable, onChange }: RoleClaimsProps) {
  const complete = role.claims.every((claim) => granted.includes(claim))
  return (
    <fieldset className="role">
      <legend>{role.label}</legend>
      <div className="claims">
        {inOrder(role.claims).map((claim) => (
          <label key={claim} className="claim">
            <input
              type="checkbox"
              checked={granted.includes(claim)}
              disabled={!editable}
              onChange={(event) =>
                onChange(
                  event.target.checked ? [...granted, claim] : granted.filter((other) => other !== claim),
                )
              }
            />
            {claimLabels[claim] ?? claim}
          </label>
        ))}
      </div>
      {editable && (
        <button
          type="button"
          className="link-button"
          aria-label={`${complete ? 'Tout décocher' : 'Tout cocher'} : ${role.label}`}
          onClick={() => onChange(complete ? [] : role.claims)}
        >
          {complete ? 'Tout décocher' : 'Tout cocher'}
        </button>
      )}
    </fieldset>
  )
}
