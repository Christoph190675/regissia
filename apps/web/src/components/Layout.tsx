import { Link, Outlet } from 'react-router'

export function Layout() {
  return (
    <>
      <header className="header">
        <Link to="/" className="brand" aria-label="Regissia, accueil">
          <img src="/favicon.svg" alt="" width="30" height="30" />
          Regissia
        </Link>
      </header>
      <main className="stage">
        <Outlet />
      </main>
    </>
  )
}
