import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { isAdmin } from '../claims.ts'
import { useSession } from '../session.tsx'
import { OrganizationSelect } from './OrganizationSelect.tsx'

export function Layout() {
  const { session } = useSession()
  return (
    <>
      <header className="header">
        <Link to="/" className="brand" aria-label="Regissia, accueil">
          <img src="/favicon.svg" alt="" width="30" height="30" />
          Regissia
        </Link>
        {session.state === 'signed_in' && (
          <nav className="menu" aria-label="Menu principal">
            {session.user.organizations && <OrganizationSelect organizations={session.user.organizations} />}
            {session.user.claims.includes('WORKSPACE:READ') && <NavLink to="/espaces">Espaces de travail</NavLink>}
            {session.user.claims.includes('ASSISTANT:READ') && <NavLink to="/competences">Compétences</NavLink>}
            {isAdmin(session.user) && <NavLink to="/connecteurs">Connecteurs</NavLink>}
            {isAdmin(session.user) && <NavLink to="/outils">Outils</NavLink>}
            {session.user.claims.includes('ACCOUNT:READ') && <NavLink to="/comptes">Comptes</NavLink>}
            <NavLink to="/compte">Mon compte</NavLink>
            <div className="signed-in">
              <span className="user-name">
                <span className="visually-hidden">Connecté : </span>
                {session.user.name}
              </span>
              <SignOutButton />
            </div>
          </nav>
        )}
      </header>
      <main className="stage">
        <Outlet />
      </main>
    </>
  )
}

function SignOutButton() {
  const { signOut } = useSession()
  const navigate = useNavigate()
  const [failed, setFailed] = useState(false)

  async function leave() {
    setFailed(false)
    const result = await signOut()
    if (result !== 'ok') return setFailed(true)
    // Même depuis une page publique, comme les conditions d'utilisation.
    await navigate('/connexion', { replace: true })
  }

  return (
    <>
      {failed && <span role="alert">Échec, réessayez.</span>}
      <button type="button" className="header-button" onClick={leave}>
        Se déconnecter
      </button>
    </>
  )
}
