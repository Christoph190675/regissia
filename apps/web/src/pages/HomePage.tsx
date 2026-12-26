import { PageCard } from '../components/PageCard.tsx'
import { useUser } from '../session.tsx'

export function HomePage() {
  const user = useUser()
  if (user.claims.length === 0) {
    return (
      <PageCard title={`Bonjour ${user.name}`} assistants={['mail']}>
        <p>
          Votre compte est actif dans l’organisation <strong>{user.organization.name}</strong>. Un
          administrateur doit encore vous donner vos droits.
        </p>
        <p>Une fois que c’est fait, rechargez cette page.</p>
      </PageCard>
    )
  }
  return (
    <PageCard title={`Bonjour ${user.name}`} assistants={['mail', 'invoices', 'social']}>
      <p>Votre scène est prête. Vous pourrez bientôt y créer votre premier assistant.</p>
    </PageCard>
  )
}
