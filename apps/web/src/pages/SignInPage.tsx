import { Link, useLocation } from 'react-router'
import { failureText, postAccount } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'
import { useSession } from '../session.tsx'

export function SignInPage() {
  const { reload } = useSession()
  const { state } = useLocation()

  async function submit(data: FormData) {
    const email = String(data.get('email')).trim()
    const password = String(data.get('password'))
    if (!email || !password) {
      return { ok: false, text: 'Indiquez votre e-mail et votre mot de passe.' }
    }

    const result = await postAccount('sign-in', { email, password })
    switch (result) {
      case 'ok':
        // Une fois la session chargée, RequireSignedOut mène à la page demandée.
        await reload()
        return undefined
      case 'invalid_credentials':
      case 'invalid_request':
        return { ok: false, text: 'E-mail ou mot de passe incorrect.' }
      case 'email_not_verified':
        return {
          ok: false,
          text: (
            <>
              Votre adresse n’est pas encore confirmée.{' '}
              <Link to="/verifier-email" state={{ email }}>
                Recevoir un nouveau lien
              </Link>
            </>
          ),
        }
      case 'sign_in_blocked':
        return {
          ok: false,
          text: 'Trop d’essais pour cette adresse. Réessayez dans 15 minutes ou choisissez un nouveau mot de passe.',
        }
      default:
        return { ok: false, text: failureText(result) }
    }
  }

  return (
    <PageCard title="Se connecter" assistants={['mail', 'invoices', 'social']}>
      <SubmitForm submitLabel="Se connecter" sendingLabel="Connexion en cours…" onSubmit={submit}>
        <Field label="E-mail" name="email" type="email" autoComplete="username" maxLength={254} />
        <PasswordField autoComplete="current-password" />
      </SubmitForm>
      <p className="after-form">
        <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link>
      </p>
      <p>
        Pas encore de compte ?{' '}
        <Link to="/inscription" state={state}>
          Créer un compte
        </Link>
      </p>
    </PageCard>
  )
}
