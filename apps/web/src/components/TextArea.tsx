import { useId, type ReactNode } from 'react'

type TextAreaProps = {
  label: string
  hint: string
  error?: string | undefined
  rows: number
  value: string
  onChange: (value: string) => void
  /** Affiché entre le libellé et la zone de texte. */
  children?: ReactNode
}

export function TextArea({ label, hint, error, rows, value, onChange, children }: TextAreaProps) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <p id={`${id}-aide`} className="hint">
        {hint}
      </p>
      {children}
      <textarea
        id={id}
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-aide ${id}-erreur` : `${id}-aide`}
      />
      {error && (
        <p id={`${id}-erreur`} className="error">
          {error}
        </p>
      )}
    </div>
  )
}
