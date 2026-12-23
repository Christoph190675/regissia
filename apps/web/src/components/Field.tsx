import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  hint?: string
  error?: string | undefined
  action?: ReactNode
}

export function Field({ label, hint, error, action, ...input }: FieldProps) {
  const id = useId()
  const describedBy = [hint && `${id}-aide`, error && `${id}-erreur`].filter(Boolean).join(' ')

  return (
    <div className="field">
      <div className="field-top">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      />
      {hint && (
        <p id={`${id}-aide`} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-erreur`} className="error">
          {error}
        </p>
      )}
    </div>
  )
}
