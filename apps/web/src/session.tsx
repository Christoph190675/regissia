import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { chooseOrganization, chosenOrganization, postAccount, UNAVAILABLE, type ApiResult } from './api.ts'
import { isAdmin } from './claims.ts'
import { PageCard } from './components/PageCard.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'

export type Organization = { id: string; name: string }

export type Role = { name: string; label: string; claims: string[] }

export type User = {
  id: string
  name: string
  email: string
  organization: Organization
  /** Toutes les organisations, pour les seules personnes qui peuvent en changer. */
  organizations?: Organization[]
  /** Rôles et claims à montrer. Les contrôles se font avec `claims`. */
  roles: Role[]
  /** Droits, écrits « FONCTIONNALITÉ:CLAIM », comme « ACCOUNT:READ ». */
  claims: string[]
}

type Session =
  | { state: 'loading' | 'unavailable' }
  /** `left` : la personne s'est déconnectée elle-même. */
  | { state: 'signed_out'; left?: boolean }
  | { state: 'signed_in'; user: User }

type SessionContextValue = {
  session: Session
  reload: () => Promise<void>
  signOut: () => Promise<ApiResult>
  /** Id de l'organisation choisie dans l'en-tête, sinon rien. */
  chosen: string | null
  switchOrganization: (id: string) => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

async function fetchSession(): Promise<Session> {
  try {
    const response = await fetch('/api/account/me')
    if (response.status === 401) return { state: 'signed_out' }
    if (!response.ok) return { state: 'unavailable' }
    const { user } = (await response.json()) as { user: User }
    return { state: 'signed_in', user }
  } catch {
    return { state: 'unavailable' }
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ state: 'loading' })
  const [chosen, setChosen] = useState(chosenOrganization)
  const switchOrganization = useCallback((id: string | null) => {
    chooseOrganization(id)
    setChosen(id)
  }, [])
  const reload = useCallback(async () => {
    const next = await fetchSession()
    // Le choix ne survit ni à une déconnexion, ni à la disparition de l'organisation.
    if (next.state === 'signed_out') switchOrganization(null)
    if (next.state === 'signed_in') {
      const stillThere = next.user.organizations?.some(({ id }) => id === chosenOrganization())
      if (!stillThere) switchOrganization(null)
    }
    setSession(next)
  }, [switchOrganization])
  const signOut = useCallback(async () => {
    const result = await postAccount('sign-out', {})
    if (result === 'ok') {
      switchOrganization(null)
      setSession({ state: 'signed_out', left: true })
    }
    return result
  }, [switchOrganization])

  useEffect(() => {
    void reload()
  }, [reload])

  return <SessionContext value={{ session, reload, signOut, chosen, switchOrganization }}>{children}</SessionContext>
}

export function useSession(): SessionContextValue {
  const value = use(SessionContext)
  if (!value) throw new Error('SessionProvider manquant')
  return value
}

export function useUser(): User {
  const { session } = useSession()
  if (session.state !== 'signed_in') throw new Error('Page à placer sous RequireSession')
  return session.user
}

/** Organisation dont les pages montrent les données : la sienne, sauf choix d'un SUPER_ADMIN. */
export function useOrganization(): Organization {
  const { chosen } = useSession()
  const { organization, organizations } = useUser()
  return organizations?.find(({ id }) => id === chosen) ?? organization
}

function Waiting({ unavailable }: { unavailable: boolean }) {
  const { reload } = useSession()
  if (!unavailable) {
    return (
      <p className="loading" role="status">
        Chargement…
      </p>
    )
  }
  return (
    <PageCard title="Service indisponible" assistants={['mail']}>
      <p role="alert">{UNAVAILABLE}</p>
      <button type="button" className="button" onClick={() => void reload()}>
        Réessayer
      </button>
    </PageCard>
  )
}

/**
 * Pages réservées aux personnes connectées. Ceci ne fait qu'orienter le visiteur :
 * c'est le backend qui protège les données.
 */
export function RequireSession() {
  const { session } = useSession()
  const location = useLocation()
  if (session.state === 'signed_in') return <Outlet />
  if (session.state === 'signed_out') {
    // Après une déconnexion voulue, la page quittée n'est pas rouverte à la personne suivante.
    return <Navigate to="/connexion" replace state={session.left ? null : { from: location }} />
  }
  return <Waiting unavailable={session.state === 'unavailable'} />
}

/** Pages réservées à un droit, à placer sous RequireSession. */
export function RequireClaim({ claim }: { claim: string }) {
  return useUser().claims.includes(claim) ? <Outlet /> : <NotFoundPage />
}

/** Pages réservées à un ADMIN, à placer sous RequireSession. */
export function RequireAdmin() {
  return isAdmin(useUser()) ? <Outlet /> : <NotFoundPage />
}

/** Pages inutiles une fois connecté : on revient à la page demandée au départ. */
export function RequireSignedOut() {
  const { session } = useSession()
  const { state } = useLocation()
  if (session.state === 'signed_out') return <Outlet />
  if (session.state === 'signed_in') return <Navigate to={state?.from ?? '/'} replace />
  return <Waiting unavailable={session.state === 'unavailable'} />
}
