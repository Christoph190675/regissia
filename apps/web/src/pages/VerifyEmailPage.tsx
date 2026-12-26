import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { failureText, INVALID_EMAIL, looksLikeEmail, postAccount, UNAVAILABLE } from '../api.ts'
import { Field } from '../components/Field.tsx'
import { PageCard } from '../components/PageCard.tsx'
import { SubmitForm } from '../components/SubmitForm.tsx'

type LinkState = 'checking' | 'confirmed' | 'invalid' | 'unavailable' | 'too_many_requests'

export function VerifyEmailPage() {
  const { hash } = useLocation()
  const token = new URLSearchParams(hash.slice(1)).get('token')
  return token ? <CheckLink key={token} token={token} /> : <CheckInbox />
}

function CheckLink({ token }: { token: string }) {
  const [state, setState] = useState<LinkState>('checking')
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    postAccount('verify-email', { token }).then((result) => {
      if (result === 'ok') setState('confirmed')
      else if (result === 'unavailable' || result === 'too_many_requests') setState(result)
      else setState('invalid')
    })
  }, [token])

  if (state === 'checking') {
    return (
      <PageCard title="Vérification du lien" assistants={['mail']}>
        <p role="status">Un instant…</p>
      </PageCard>
    )
  }
  if (state === 'confirmed') {
    return (
      <PageCard title="Votre adresse est confirmée" assistants={['mail', 'invoices', 'social']}>
        <p role="status">Votre compte est prêt. Il ne reste qu’à vous connecter.</p>
        <Link to="/connexion" className="button">
          Se connecter
        </Link>
      </PageCard>
    )
  }
  if (state === 'invalid') {
    return (
      <PageCard title="Ce lien n’est plus valable" assistants={['mail']}>
        <p role="alert">Il a expiré ou a été remplacé par un lien plus récent. Demandez-en un nouveau.</p>
        <ResendForm />
      </PageCard>
    )
  }
  return (
    <PageCard title="Vérification impossible" assistants={['mail']}>
      <p role="alert">
        {state === 'too_many_requests'
          ? 'Trop de demandes en peu de temps. Rouvrez le lien dans une minute.'
          : UNAVAILABLE}
      </p>
    </PageCard>
  )
}

function CheckInbox() {
  const { state } = useLocation()
  const { email, sent } = (state ?? {}) as { email?: string; sent?: boolean }

  return (
    <PageCard title="Vérifiez vos e-mails" assistants={['mail']}>
      {sent ? (
        <p>
          Un message vient de partir vers <strong className="address">{email}</strong>. Ouvrez-le et cliquez
          sur le lien, valable une heure.
        </p>
      ) : (
        <p>Ouvrez le message reçu et cliquez sur le lien, valable une heure.</p>
      )}
      <p>Rien reçu ? Regardez dans les indésirables ou demandez un nouveau lien.</p>
      <ResendForm email={email} />
    </PageCard>
  )
}

function ResendForm({ email = '' }: { email?: string | undefined }) {
  const [error, setError] = useState<string>()

  async function submit(data: FormData) {
    const address = String(data.get('email')).trim()
    const valid = looksLikeEmail(address)
    setError(valid ? undefined : INVALID_EMAIL)
    if (!valid) return undefined
    const result = await postAccount('resend-verification', { email: address })
    if (result !== 'ok') return { ok: false, text: failureText(result) }
    return { ok: true, text: 'Si un compte attend une confirmation, un nouveau lien vient de partir.' }
  }

  return (
    <SubmitForm submitLabel="Recevoir un nouveau lien" sendingLabel="Envoi en cours…" onSubmit={submit}>
      <Field label="E-mail" name="email" type="email" autoComplete="email" defaultValue={email} error={error} />
    </SubmitForm>
  )
}
