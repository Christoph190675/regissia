import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { failureText, postAccount } from '../api.ts'
import { PageCard } from '../components/PageCard.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'
import { PASSWORD_HINT, PASSWORD_LEAKED, passwordProblem } from '../password.ts'
import { useSession } from '../session.tsx'

export function NewPasswordPage() {
  const { hash } = useLocation()
  const { reload } = useSession()
  const token = new URLSearchParams(hash.slice(1)).get('token')
  const [state, setState] = useState<'form' | 'done' | 'invalid'>(token ? 'form' : 'invalid')
  const [error, setError] = useState<string>()

  async function submit(data: FormData) {
    const password = String(data.get('password'))
    const problem = passwordProblem(password)
    setError(problem)
    if (problem) return undefined

    const result = await postAccount('reset-password', { token, password })
    if (result === 'password_leaked') {
      setError(PASSWORD_LEAKED)
    } else if (result === 'invalid_link' || result === 'invalid_request') {
      setState('invalid')
    } else if (result === 'ok') {
      // Toutes les sessions sont fermées, y compris celle de ce navigateur.
      await reload()
      setState('done')
    } else {
      return { ok: false, text: failureText(result) }
    }
    return undefined
  }

  if (state === 'done') {
    return (
      <PageCard title="Mot de passe changé" assistants={['mail', 'invoices', 'social']}>
        <p role="status">Tous vos appareils ont été déconnectés. Connectez-vous avec le nouveau.</p>
        <Link to="/connexion" className="button">
          Se connecter
        </Link>
      </PageCard>
    )
  }
  if (state === 'invalid') {
    return (
      <PageCard title="Ce lien n’est plus valable" assistants={['mail']}>
        <p role="alert">Il a expiré ou a déjà servi. Demandez-en un nouveau.</p>
        <Link to="/mot-de-passe-oublie" className="button">
          Recevoir un nouveau lien
        </Link>
      </PageCard>
    )
  }
  return (
    <PageCard title="Nouveau mot de passe" assistants={['mail']}>
      <SubmitForm submitLabel="Enregistrer" sendingLabel="Enregistrement…" onSubmit={submit}>
        <PasswordField
          label="Nouveau mot de passe"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={error}
        />
      </SubmitForm>
    </PageCard>
  )
}
