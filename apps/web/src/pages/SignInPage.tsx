import { useState, type ReactNode, type SubmitEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { postAccount, TOO_MANY_REQUESTS, UNAVAILABLE } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { useSession } from '../session.tsx'

export function SignInPage() {
  const { reload } = useSession()
  const { state } = useLocation()
  const [failure, setFailure] = useState<ReactNode>()
  const [sending, setSending] = useState(false)

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email')).trim()
    const password = String(data.get('password'))
    setFailure(undefined)
    if (!email || !password) {
      setFailure('Indiquez votre e-mail et votre mot de passe.')
      return
    }

    setSending(true)
    const result = await postAccount('sign-in', { email, password })
    // Une fois la session chargée, RequireSignedOut mène à la page demandée.
    if (result === 'ok') await reload()
    setSending(false)

    if (result === 'email_not_verified') {
      setFailure(
        <>
          Votre adresse n’est pas encore confirmée.{' '}
          <Link to="/verifier-email" state={{ email }}>
            Recevoir un nouveau lien
          </Link>
        </>,
      )
    } else if (result === 'sign_in_blocked') {
      setFailure('Trop d’essais pour cette adresse. Réessayez dans 15 minutes.')
    } else if (result === 'too_many_requests') {
      setFailure(TOO_MANY_REQUESTS)
    } else if (result === 'unavailable') {
      setFailure(UNAVAILABLE)
    } else if (result !== 'ok') {
      setFailure('E-mail ou mot de passe incorrect.')
    }
  }

  return (
    <PageCard title="Se connecter" agents={['mail', 'invoices', 'social']}>
      <form onSubmit={submit} noValidate>
        <Field label="E-mail" name="email" type="email" autoComplete="username" maxLength={254} />
        <PasswordField autoComplete="current-password" />
        {failure && (
          <p className="notice notice-error" role="alert">
            {failure}
          </p>
        )}
        <button type="submit" className="button button-wide" aria-disabled={sending}>
          {sending ? 'Connexion en cours…' : 'Se connecter'}
        </button>
        <p>
          Pas encore de compte ?{' '}
          <Link to="/inscription" state={state}>
            Créer un compte
          </Link>
        </p>
      </form>
    </PageCard>
  )
}
