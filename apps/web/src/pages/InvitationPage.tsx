import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { failureText, postAccount, UNAVAILABLE } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'
import { TERMS_REQUIRED, TermsField } from '../components/TermsField.tsx'
import { PASSWORD_HINT, PASSWORD_LEAKED, passwordProblem } from '../password.ts'
import { useSession } from '../session.tsx'

type Invitation = { email: string; organization: string }
type State = 'checking' | 'form' | 'done' | 'invalid' | 'account_exists' | 'unavailable'
type Errors = { name?: string; password?: string; acceptTerms?: string }

export function InvitationPage() {
  const { hash } = useLocation()
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? ''
  return <Activation key={token} token={token} />
}

function Activation({ token }: { token: string }) {
  const { session } = useSession()
  const [state, setState] = useState<State>(token ? 'checking' : 'invalid')
  const [invitation, setInvitation] = useState<Invitation>()
  const [errors, setErrors] = useState<Errors>({})

  useEffect(() => {
    if (!token) return
    fetch('/api/account/open-invitation', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        if (response.status === 400) return setState('invalid')
        if (!response.ok) return setState('unavailable')
        setInvitation(((await response.json()) as { invitation: Invitation }).invitation)
        setState('form')
      })
      .catch(() => setState('unavailable'))
  }, [token])

  async function submit(data: FormData) {
    const name = String(data.get('name')).trim()
    const password = String(data.get('password'))
    const acceptTerms = data.get('acceptTerms') === 'on'
    const problem = passwordProblem(password)
    const found: Errors = {
      ...(!name && { name: 'Indiquez votre prénom.' }),
      ...(problem && { password: problem }),
      ...(!acceptTerms && { acceptTerms: TERMS_REQUIRED }),
    }
    setErrors(found)
    if (Object.keys(found).length > 0) return undefined

    const result = await postAccount('accept-invitation', { token, name, password, acceptTerms })
    if (result === 'ok') setState('done')
    else if (result === 'invalid_link') setState('invalid')
    else if (result === 'account_exists') setState('account_exists')
    else if (result === 'password_leaked') setErrors({ password: PASSWORD_LEAKED })
    else return { ok: false, text: failureText(result) }
    return undefined
  }

  if (state === 'checking') {
    return (
      <PageCard title="Vérification du lien" assistants={['mail']}>
        <p role="status">Un instant…</p>
      </PageCard>
    )
  }
  if (state === 'unavailable') {
    return (
      <PageCard title="Vérification impossible" assistants={['mail']}>
        <p role="alert">{UNAVAILABLE}</p>
      </PageCard>
    )
  }
  if (state === 'invalid') {
    return (
      <PageCard title="Ce lien n’est plus valable" assistants={['mail']}>
        <p role="alert">
          Il a expiré, a déjà servi ou a été remplacé. Demandez un nouveau lien à la personne qui gère les
          comptes de votre organisation.
        </p>
      </PageCard>
    )
  }
  if (state === 'done' || state === 'account_exists') {
    const done = state === 'done'
    return (
      <PageCard title={done ? 'Votre compte est prêt' : 'Vous avez déjà un compte'} assistants={['mail']}>
        <p role="status">
          {done
            ? 'Il ne reste qu’à vous connecter.'
            : 'Un compte n’appartient qu’à une seule organisation. Le vôtre n’a pas changé.'}
        </p>
        {done && session.state === 'signed_in' && (
          <p>Un autre compte est ouvert dans ce navigateur : déconnectez-vous d’abord.</p>
        )}
        <Link to="/connexion" className="button">
          Se connecter
        </Link>
      </PageCard>
    )
  }
  return (
    <PageCard title="Activer votre compte" assistants={['mail', 'invoices', 'social']}>
      <p className="address">
        L’organisation <strong>{invitation?.organization}</strong> a ajouté un compte pour{' '}
        <strong>{invitation?.email}</strong>.
      </p>
      <SubmitForm submitLabel="Activer mon compte" sendingLabel="Activation…" onSubmit={submit}>
        <Field label="Prénom" name="name" autoComplete="given-name" maxLength={80} error={errors.name} />
        <PasswordField autoComplete="new-password" hint={PASSWORD_HINT} error={errors.password} />
        <TermsField error={errors.acceptTerms} />
      </SubmitForm>
    </PageCard>
  )
}
