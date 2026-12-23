import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { failureText, INVALID_EMAIL, looksLikeEmail, postAccount } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'
import { PASSWORD_HINT, PASSWORD_LEAKED, passwordProblem } from '../password.ts'

type Errors = Partial<Record<'name' | 'organizationName' | 'email' | 'password' | 'acceptTerms', string>>

type Values = {
  name: string
  organizationName: string
  email: string
  password: string
  acceptTerms: boolean
}

function validate(values: Values) {
  const errors: Errors = {}
  if (!values.name) errors.name = 'Indiquez votre prénom.'
  if (!values.organizationName) errors.organizationName = 'Indiquez le nom de votre organisation.'
  if (!looksLikeEmail(values.email)) errors.email = INVALID_EMAIL
  const problem = passwordProblem(values.password)
  if (problem) errors.password = problem
  if (!values.acceptTerms) errors.acceptTerms = 'Acceptez les conditions pour créer un compte.'
  return errors
}

export function SignUpPage() {
  const navigate = useNavigate()
  const [errors, setErrors] = useState<Errors>({})

  async function submit(data: FormData) {
    const values = {
      name: String(data.get('name')).trim(),
      organizationName: String(data.get('organizationName')).trim(),
      email: String(data.get('email')).trim(),
      password: String(data.get('password')),
      acceptTerms: data.get('acceptTerms') === 'on',
    }
    const found = validate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return undefined

    const result = await postAccount('sign-up', values)
    if (result === 'ok') {
      navigate('/verifier-email', { state: { email: values.email, sent: true } })
      return undefined
    }
    if (result === 'password_leaked') {
      setErrors({ password: PASSWORD_LEAKED })
      return undefined
    }
    if (result === 'organization_reserved') {
      setErrors({ organizationName: 'Ce nom est réservé. Choisissez-en un autre.' })
      return undefined
    }
    return { ok: false, text: failureText(result) }
  }

  return (
    <PageCard title="Créer un compte" agents={['mail', 'invoices', 'social']}>
      <SubmitForm submitLabel="Créer mon compte" sendingLabel="Création en cours…" onSubmit={submit}>
        <Field label="Prénom" name="name" autoComplete="given-name" maxLength={80} error={errors.name} />
        <Field
          label="Nom de l’organisation"
          name="organizationName"
          autoComplete="organization"
          maxLength={100}
          hint="Votre entreprise, votre association ou simplement votre nom."
          error={errors.organizationName}
        />
        <Field
          label="E-mail"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          error={errors.email}
        />
        <PasswordField
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={errors.password}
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
                conditions d’utilisation (nouvel onglet)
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
      </SubmitForm>
      <p className="after-form">
        Déjà un compte ? <Link to="/connexion">Se connecter</Link>
      </p>
      <p className="hint">
        Vos données servent à gérer votre compte.{' '}
        <Link to="/confidentialite" target="_blank">
          En savoir plus (nouvel onglet)
        </Link>
      </p>
    </PageCard>
  )
}
