import { useState } from 'react'
import { Link } from 'react-router'
import { failureText, INVALID_EMAIL, looksLikeEmail, postAccount } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'

export function ForgotPasswordPage() {
  const [error, setError] = useState<string>()

  async function submit(data: FormData) {
    const email = String(data.get('email')).trim()
    const valid = looksLikeEmail(email)
    setError(valid ? undefined : INVALID_EMAIL)
    if (!valid) return undefined

    const result = await postAccount('forgot-password', { email })
    if (result !== 'ok') return { ok: false, text: failureText(result) }
    return {
      ok: true,
      text: 'Si un compte existe avec cette adresse, un lien valable une heure vient de partir. Regardez aussi dans les indésirables.',
    }
  }

  return (
    <PageCard title="Mot de passe oublié" assistants={['mail']}>
      <p>Indiquez votre e-mail pour recevoir un lien et choisir un nouveau mot de passe.</p>
      <SubmitForm submitLabel="Recevoir le lien" sendingLabel="Envoi en cours…" onSubmit={submit}>
        <Field label="E-mail" name="email" type="email" autoComplete="username" error={error} />
      </SubmitForm>
      <p className="after-form">
        <Link to="/connexion">Revenir à la connexion</Link>
      </p>
    </PageCard>
  )
}
