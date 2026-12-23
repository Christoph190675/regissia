import { useState } from 'react'
import { Link, Outlet } from 'react-router'
import { postAccount } from '../api.ts'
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
            {session.user.claims.includes('WORKSPACE:READ') && <Link to="/espaces">Espaces de travail</Link>}
            {session.user.claims.includes('ACCOUNT:READ') && <Link to="/comptes">Comptes</Link>}
            <Link to="/compte">Mon compte</Link>
            <SignOutButton />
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
  const { reload } = useSession()
  const [failed, setFailed] = useState(false)

  async function signOut() {
    setFailed(false)
    const result = await postAccount('sign-out', {})
    if (result === 'ok') await reload()
    else setFailed(true)
  }

  return (
    <>
      {failed && <span role="alert">Échec, réessayez.</span>}
      <button type="button" className="header-button" onClick={signOut}>
        Se déconnecter
      </button>
    </>
  )
}
