import { Link } from 'react-router'

export const TERMS_REQUIRED = 'Acceptez les conditions pour créer un compte.'

export function TermsField({ error }: { error?: string | undefined }) {
  return (
    <div className="field">
      <label className="checkbox">
        <input
          type="checkbox"
          name="acceptTerms"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'conditions-erreur' : undefined}
        />
        <span>
          J’accepte les{' '}
          <Link to="/conditions" target="_blank">
            conditions d’utilisation (nouvel onglet)
          </Link>
          .
        </span>
      </label>
      {error && (
        <p id="conditions-erreur" className="error">
          {error}
        </p>
      )}
    </div>
  )
}
