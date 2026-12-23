import { useState, type ReactNode, type SubmitEvent } from 'react'

export type Notice = { ok: boolean; text: ReactNode }

type SubmitFormProps = {
  submitLabel: string
  sendingLabel: string
  danger?: boolean
  /** Renvoie le message à afficher, ou rien si la page change. */
  onSubmit: (data: FormData, form: HTMLFormElement) => Promise<Notice | undefined>
  children: ReactNode
}

/** Formulaire commun : un seul envoi à la fois, et un message annoncé aux lecteurs d'écran. */
export function SubmitForm({ submitLabel, sendingLabel, danger, onSubmit, children }: SubmitFormProps) {
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<Notice>()

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const form = event.currentTarget
    setNotice(undefined)
    setSending(true)
    const result = await onSubmit(new FormData(form), form)
    setSending(false)
    setNotice(result)
    // Une fois les erreurs affichées, place le curseur sur le premier champ à corriger.
    requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
  }

  return (
    <form onSubmit={submit} noValidate>
      {children}
      {notice && (
        <p className={notice.ok ? 'notice' : 'notice notice-error'} role={notice.ok ? 'status' : 'alert'}>
          {notice.text}
        </p>
      )}
      <button
        type="submit"
        className={danger ? 'button button-wide button-danger' : 'button button-wide'}
        aria-disabled={sending}
      >
        {sending ? sendingLabel : submitLabel}
      </button>
    </form>
  )
}
