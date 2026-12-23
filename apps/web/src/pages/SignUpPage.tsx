import { useRef, useState, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { looksLikeEmail, postAccount, TOO_MANY_REQUESTS, UNAVAILABLE } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'

const PASSWORD_MIN_LENGTH = 15
const PASSWORD_MAX_LENGTH = 128

type Errors = Partial<Record<'name' | 'email' | 'password' | 'acceptTerms', string>>

function validate(values: { name: string; email: string; password: string; acceptTerms: boolean }) {
  const errors: Errors = {}
  if (!values.name) errors.name = 'Indiquez votre prénom.'
  if (!looksLikeEmail(values.email)) {
    errors.email = 'Indiquez une adresse e-mail complète, comme camille@exemple.fr.'
  }
  const missing = PASSWORD_MIN_LENGTH - values.password.length
  if (!values.password) {
    errors.password = 'Choisissez un mot de passe.'
  } else if (missing > 0) {
    errors.password = `Il manque ${missing} caractère${missing > 1 ? 's' : ''}. Ajoutez un mot ou deux.`
  } else if (values.password.length > PASSWORD_MAX_LENGTH) {
    errors.password = `Choisissez ${PASSWORD_MAX_LENGTH} caractères au maximum.`
  }
  if (!values.acceptTerms) errors.acceptTerms = 'Acceptez les conditions pour créer un compte.'
  return errors
}

export function SignUpPage() {
  const navigate = useNavigate()
  const form = useRef<HTMLFormElement>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [failure, setFailure] = useState<string>()
  const [sending, setSending] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  function showErrors(found: Errors) {
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const data = new FormData(event.currentTarget)
    const values = {
      name: String(data.get('name')).trim(),
      email: String(data.get('email')).trim(),
      password: String(data.get('password')),
      acceptTerms: data.get('acceptTerms') === 'on',
    }

    setFailure(undefined)
    const found = validate(values)
    showErrors(found)
    if (Object.keys(found).length > 0) return

    setSending(true)
    const result = await postAccount('sign-up', values)
    setSending(false)

    if (result === 'ok') {
      navigate('/verifier-email', { state: { email: values.email } })
    } else if (result === 'password_leaked') {
      showErrors({
        password: 'Ce mot de passe figure dans une fuite de données connue. Choisissez-en un autre.',
      })
    } else if (result === 'too_many_requests') {
      setFailure(TOO_MANY_REQUESTS)
    } else if (result === 'invalid_request') {
      setFailure('Une information n’a pas été acceptée. Vérifiez votre adresse e-mail.')
    } else {
      setFailure(UNAVAILABLE)
    }
  }

  return (
    <PageCard title="Créer un compte" agents={['mail', 'invoices', 'social']}>
      <form ref={form} onSubmit={submit} noValidate>
        <Field label="Prénom" name="name" autoComplete="given-name" maxLength={80} error={errors.name} />
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          error={errors.email}
        />
        <Field
          label="Mot de passe"
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          hint={`${PASSWORD_MIN_LENGTH} caractères minimum. Une phrase facile à retenir convient très bien.`}
          error={errors.password}
          action={
            <button
              type="button"
              className="link-button"
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? 'Masquer' : 'Afficher'}
            </button>
          }
        />
        <div className="field">
          <label className="checkbox">
            <input
              type="checkbox"
              name="acceptTerms"
              aria-invalid={errors.acceptTerms ? true : undefined}
              aria-describedby={errors.acceptTerms ? 'conditions-erreur' : undefined}
            />
            <span>
              J’accepte les{' '}
              <Link to="/conditions" target="_blank">
                conditions d’utilisation
              </Link>
              .
            </span>
          </label>
          {errors.acceptTerms && (
            <p id="conditions-erreur" className="error">
              {errors.acceptTerms}
            </p>
          )}
        </div>
        {failure && (
          <p className="notice notice-error" role="alert">
            {failure}
          </p>
        )}
        <button type="submit" className="button button-wide" aria-disabled={sending}>
          {sending ? 'Création en cours…' : 'Créer mon compte'}
        </button>
        <p className="hint">
          Vos données servent à gérer votre compte.{' '}
          <Link to="/confidentialite" target="_blank">
            En savoir plus
          </Link>
        </p>
      </form>
    </PageCard>
  )
}
