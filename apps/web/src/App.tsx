import { Route, Routes } from 'react-router'
import { Layout } from './components/Layout.tsx'
import { AccountPage } from './pages/AccountPage.tsx'
import { AccountsPage } from './pages/AccountsPage.tsx'
import { AssistantPage } from './pages/AssistantPage.tsx'
import { CompetencePage } from './pages/CompetencePage.tsx'
import { CompetencesPage } from './pages/CompetencesPage.tsx'
import { ConnectorsPage } from './pages/ConnectorsPage.tsx'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { InvitationPage } from './pages/InvitationPage.tsx'
import { LegalPage } from './pages/LegalPage.tsx'
import { NewPasswordPage } from './pages/NewPasswordPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { SignInPage } from './pages/SignInPage.tsx'
import { SignUpPage } from './pages/SignUpPage.tsx'
import { VerifyEmailPage } from './pages/VerifyEmailPage.tsx'
import { WorkspacesPage } from './pages/WorkspacesPage.tsx'
import { RequireAdmin, RequireClaim, RequireSession, RequireSignedOut, SessionProvider } from './session.tsx'

export function App() {
  return (
    <SessionProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route element={<RequireSession />}>
            <Route index element={<HomePage />} />
            <Route path="compte" element={<AccountPage />} />
            <Route element={<RequireClaim claim="ACCOUNT:READ" />}>
              <Route path="comptes" element={<AccountsPage />} />
            </Route>
            <Route element={<RequireClaim claim="WORKSPACE:READ" />}>
              <Route path="espaces/:id?" element={<WorkspacesPage />} />
            </Route>
            <Route element={<RequireClaim claim="ASSISTANT:READ" />}>
              <Route path="espaces/:space/assistants/:id" element={<AssistantPage />} />
              <Route path="competences" element={<CompetencesPage />} />
              <Route path="competences/:id" element={<CompetencePage />} />
            </Route>
            <Route element={<RequireAdmin />}>
              <Route path="connecteurs" element={<ConnectorsPage />} />
            </Route>
          </Route>
          <Route element={<RequireSignedOut />}>
            <Route path="connexion" element={<SignInPage />} />
            <Route path="inscription" element={<SignUpPage />} />
          </Route>
          <Route path="verifier-email" element={<VerifyEmailPage />} />
          <Route path="invitation" element={<InvitationPage />} />
          <Route path="mot-de-passe-oublie" element={<ForgotPasswordPage />} />
          <Route path="nouveau-mot-de-passe" element={<NewPasswordPage />} />
          <Route path="conditions" element={<LegalPage title="Conditions d’utilisation" />} />
          <Route path="confidentialite" element={<LegalPage title="Confidentialité" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </SessionProvider>
  )
}
