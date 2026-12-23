import { useState } from 'react'
import { Field } from './Field.tsx'

type PasswordFieldProps = {
  label?: string
  name?: string
  autoComplete: 'current-password' | 'new-password'
  hint?: string
  error?: string | undefined
}

export function PasswordField({ label = 'Mot de passe', name = 'password', ...props }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  return (
    <Field
      label={label}
      name={name}
      type={visible ? 'text' : 'password'}
      {...props}
      action={
        <button
          type="button"
          className="link-button"
          aria-label={`${visible ? 'Masquer' : 'Afficher'} : ${label.toLowerCase()}`}
          onClick={() => setVisible(!visible)}
        >
          {visible ? 'Masquer' : 'Afficher'}
        </button>
      }
    />
  )
}
