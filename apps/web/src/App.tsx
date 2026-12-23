import { Route, Routes } from 'react-router'
import { Layout } from './components/Layout.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { LegalPage } from './pages/LegalPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { SignUpPage } from './pages/SignUpPage.tsx'
import { VerifyEmailPage } from './pages/VerifyEmailPage.tsx'

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="inscription" element={<SignUpPage />} />
        <Route path="verifier-email" element={<VerifyEmailPage />} />
        <Route path="conditions" element={<LegalPage title="Conditions d’utilisation" />} />
        <Route path="confidentialite" element={<LegalPage title="Confidentialité" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
