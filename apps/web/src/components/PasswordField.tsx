import { useState } from 'react'
import { Field } from './Field.tsx'

type PasswordFieldProps = {
  autoComplete: 'current-password' | 'new-password'
  hint?: string
  error?: string | undefined
}

export function PasswordField({ hint, ...props }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  return (
    <Field
      label="Mot de passe"
      name="password"
      type={visible ? 'text' : 'password'}
      {...(hint ? { hint } : {})}
      {...props}
      action={
        <button
          type="button"
          className="link-button"
          aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          onClick={() => setVisible(!visible)}
        >
          {visible ? 'Masquer' : 'Afficher'}
        </button>
      }
    />
  )
}
