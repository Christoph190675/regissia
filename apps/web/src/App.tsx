import { Route, Routes } from 'react-router'
import { Layout } from './components/Layout.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { LegalPage } from './pages/LegalPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { SignInPage } from './pages/SignInPage.tsx'
import { SignUpPage } from './pages/SignUpPage.tsx'
import { VerifyEmailPage } from './pages/VerifyEmailPage.tsx'
import { RequireSession, RequireSignedOut, SessionProvider } from './session.tsx'

export function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route element={<RequireSession />}>
            <Route index element={<HomePage />} />
          </Route>
          <Route element={<RequireSignedOut />}>
            <Route path="connexion" element={<SignInPage />} />
            <Route path="inscription" element={<SignUpPage />} />
          </Route>
          <Route path="verifier-email" element={<VerifyEmailPage />} />
          <Route path="conditions" element={<LegalPage title="Conditions d’utilisation" />} />
          <Route path="confidentialite" element={<LegalPage title="Confidentialité" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </SessionProvider>
  )
}
