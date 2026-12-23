import { PageCard } from '../components/PageCard.tsx'
import { useUser } from '../session.tsx'

export function HomePage() {
  const user = useUser()
  return (
    <PageCard title={`Bonjour ${user.name}`} agents={['mail', 'invoices', 'social']}>
      <p>Votre scène est prête. Vous pourrez bientôt y créer votre premier agent.</p>
    </PageCard>
  )
}
