import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <section className="card">
      <h1>Cette page n’existe pas</h1>
      <p>L’adresse est peut-être incomplète ou a changé.</p>
      <Link to="/" className="button">
        Revenir à l’accueil
      </Link>
    </section>
  )
}
