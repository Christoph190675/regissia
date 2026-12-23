import { Link } from 'react-router'
import { PageCard } from '../components/PageCard.tsx'

export function NotFoundPage() {
  return (
    <PageCard title="Cette page n’existe pas">
      <p>L’adresse est peut-être incomplète ou a changé.</p>
      <Link to="/" className="button">
        Revenir à l’accueil
      </Link>
    </PageCard>
  )
}
