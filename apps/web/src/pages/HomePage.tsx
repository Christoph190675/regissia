import { Link } from 'react-router'
import { PageCard } from '../components/PageCard.tsx'

export function HomePage() {
  return (
    <PageCard title="Bienvenue sur Regissia" agents={['mail', 'invoices', 'social']}>
      <p>Créez votre compte pour préparer votre première équipe d’agents.</p>
      <Link to="/inscription" className="button">
        Créer un compte
      </Link>
    </PageCard>
  )
}
