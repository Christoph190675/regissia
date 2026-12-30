import { useState } from 'react'
import { failureText, postAccount, type ApiResult } from '../api.ts'
import { ADMIN, claimLabel, inOrder } from '../claims.ts'
import { Field } from '../components/Field.tsx'
import { LinkedAccounts } from '../components/LinkedAccounts.tsx'
import { OrganizationLabel } from '../components/OrganizationLabel.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { SubmitForm, type Notice } from '../components/SubmitForm.tsx'
import { PASSWORD_HINT, PASSWORD_LEAKED, passwordProblem } from '../password.ts'
import { useSession, useUser, type Role } from '../session.tsx'

const WRONG_PASSWORD = 'Ce n’est pas votre mot de passe actuel.'

export function AccountPage() {
  const user = useUser()
  return (
    <PageCard title="Mon compte">
      <p className="address">
        {user.email}
        <OrganizationLabel organization={user.organization} />
      </p>
      <RightsSection roles={user.roles} />
      <LinkedAccounts />
      <NameSection name={user.name} />
      <PasswordSection />
      <DeleteSection />
    </PageCard>
  )
}

/** En lecture seule : seul un ADMIN change les droits, sur la page « Comptes ». */
function RightsSection({ roles }: { roles: Role[] }) {
  return (
    <section className="section">
      <h2>Mes droits</h2>
      {roles.length === 0 && (
        <p>Aucun droit pour l’instant. Un administrateur de votre organisation doit vous en donner.</p>
      )}
      <dl className="rights">
        {roles.map(({ name, label, claims }) => (
          <div key={name}>
            <dt>{label}</dt>
            <dd>
              {name === ADMIN
                ? 'Tous les droits dans votre organisation'
                : inOrder(claims).map(claimLabel).join(', ')}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Une session fermée ailleurs ramène à la connexion, au lieu d'afficher une erreur. */
function useFailure() {
  const { reload } = useSession()
  return async (result: ApiResult): Promise<Notice | undefined> => {
    if (result !== 'signed_out') return { ok: false, text: failureText(result) }
    await reload()
    return undefined
  }
}

function NameSection({ name }: { name: string }) {
  const { reload } = useSession()
  const fail = useFailure()
  const [error, setError] = useState<string>()

  async function submit(data: FormData) {
    const value = String(data.get('name')).trim()
    setError(value ? undefined : 'Indiquez votre prénom.')
    if (!value) return undefined
    const result = await postAccount('change-name', { name: value })
    if (result !== 'ok') return fail(result)
    await reload()
    return { ok: true, text: 'Votre prénom est enregistré.' }
  }

  return (
    <section className="section">
      <h2>Prénom</h2>
      <SubmitForm submitLabel="Enregistrer" sendingLabel="Enregistrement…" onSubmit={submit}>
        <Field
          label="Votre prénom"
          name="name"
          autoComplete="given-name"
          maxLength={80}
          defaultValue={name}
          error={error}
        />
      </SubmitForm>
    </section>
  )
}

function PasswordSection() {
  const fail = useFailure()
  const [errors, setErrors] = useState<{ current?: string | undefined; next?: string | undefined }>({})

  async function submit(data: FormData, form: HTMLFormElement) {
    const currentPassword = String(data.get('currentPassword'))
    const newPassword = String(data.get('newPassword'))
    const found = {
      current: currentPassword ? undefined : 'Indiquez votre mot de passe actuel.',
      next: passwordProblem(newPassword),
    }
    setErrors(found)
    if (found.current || found.next) return undefined

    const result = await postAccount('change-password', { currentPassword, newPassword })
    if (result === 'invalid_credentials') {
      setErrors({ current: WRONG_PASSWORD })
      return undefined
    }
    if (result === 'password_leaked') {
      setErrors({ next: PASSWORD_LEAKED })
      return undefined
    }
    if (result !== 'ok') return fail(result)
    form.reset()
    return { ok: true, text: 'Mot de passe changé. Vos autres appareils sont déconnectés.' }
  }

  return (
    <section className="section">
      <h2>Mot de passe</h2>
      <SubmitForm submitLabel="Changer le mot de passe" sendingLabel="Changement…" onSubmit={submit}>
        <PasswordField
          label="Mot de passe actuel"
          name="currentPassword"
          autoComplete="current-password"
          error={errors.current}
        />
        <PasswordField
          label="Nouveau mot de passe"
          name="newPassword"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={errors.next}
        />
      </SubmitForm>
    </section>
  )
}

function DeleteSection() {
  const { reload } = useSession()
  const fail = useFailure()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()

  async function submit(data: FormData) {
    const password = String(data.get('deletePassword'))
    setError(password ? undefined : 'Indiquez votre mot de passe pour confirmer.')
    if (!password) return undefined
    const result = await postAccount('delete', { password })
    if (result === 'invalid_credentials') {
      setError(WRONG_PASSWORD)
      return undefined
    }
    if (result !== 'ok') return fail(result)
    await reload()
    return undefined
  }

  return (
    <section className="section">
      <h2>Supprimer mon compte</h2>
      <p>Votre compte et vos données seront effacés tout de suite, sans retour possible.</p>
      {open ? (
        <>
          <SubmitForm
            danger
            submitLabel="Supprimer définitivement"
            sendingLabel="Suppression…"
            onSubmit={submit}
          >
            <PasswordField
              label="Mot de passe pour confirmer"
              name="deletePassword"
              autoComplete="current-password"
              error={error}
            />
          </SubmitForm>
          <button type="button" className="link-button" onClick={() => setOpen(false)}>
            Garder mon compte
          </button>
        </>
      ) : (
        <button type="button" className="link-button" onClick={() => setOpen(true)}>
          Je veux supprimer mon compte
        </button>
      )}
    </section>
  )
}
