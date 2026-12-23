import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'

let calls: { url: string; body: unknown }[]
let reply: { code: number; status: string }
let signedIn: boolean
let claims: string[]
let organizations: { id: string; name: string }[] | undefined
let workspaces: { id: string; parentId: string | null; name: string }[]
let roles: { name: string; label: string; claims: string[] }[]

beforeEach(() => {
  calls = []
  reply = { code: 200, status: 'ok' }
  signedIn = false
  claims = ['AGENT:READ']
  roles = []
  organizations = undefined
  workspaces = [
    { id: 'w2', parentId: 'w1', name: 'Dupont' },
    { id: 'w3', parentId: null, name: 'Dossier 10' },
    { id: 'w4', parentId: null, name: 'Dossier 2' },
    { id: 'w1', parentId: null, name: 'Clients' },
  ]
  sessionStorage.clear()
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (url === '/api/account/me') {
      if (!signedIn) return Response.json({ status: 'signed_out' }, { status: 401 })
      const user = { name: 'Camille', email: 'camille@example.com', organization: { id: 'org-1', name: 'Fleurs' }, organizations, roles, claims }
      return Response.json({ status: 'ok', user })
    }
    const organization = { id: new Headers(init.headers).get('x-organization-id') ?? 'org-1', name: '' }
    if (url.startsWith('/api/accounts?')) return Response.json({ ...listing, organization })
    if (url === '/api/workspaces' && !init.method) {
      return Response.json({ organization, workspaces: organization.id === 'org-1' ? workspaces : [] })
    }
    if (reply.code === 200 && url.endsWith('/sign-in')) signedIn = true
    if (reply.code === 200 && url.endsWith('/sign-out')) signedIn = false
    if (url === '/api/account/open-invitation' && reply.code === 200) {
      return Response.json({ status: 'ok', invitation: { email: 'lea@example.com', organization: 'Fleurs' } })
    }
    calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : init.method })
    return Response.json({ status: reply.status }, { status: reply.code })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const listing = {
  more: false,
  canInvite: true,
  invitations: [{ id: '9', email: 'hugo@example.com', expiresAt: '2027-01-05T12:00:00Z' }],
  roles: [
    { name: 'ADMIN', label: 'Administrateur', claims: [] },
    { name: 'AGENT', label: 'Agents', claims: ['CREATE', 'READ'] },
    { name: 'WORKSPACE', label: 'Espaces de travail', claims: ['CREATE', 'READ'] },
  ],
  accounts: [
    {
      id: '1',
      name: 'Léa',
      email: 'lea@example.com',
      organization: { id: 'org-1', name: 'Fleurs' },
      roles: [{ name: 'AGENT', claims: ['CREATE', 'READ'] }],
      editable: true,
    },
  ],
}

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

function fillSignUp(password = 'une phrase assez longue') {
  fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: ' Camille ' } })
  fireEvent.change(screen.getByLabelText('Nom de l’organisation'), { target: { value: ' Fleurs ' } })
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'camille@example.com' } })
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: password } })
  fireEvent.click(screen.getByRole('checkbox'))
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

test('une adresse inconnue propose de revenir à l’accueil', () => {
  open('/nulle-part')
  expect(screen.getByRole('link', { name: 'Revenir à l’accueil' }).getAttribute('href')).toBe('/')
})

test('l’inscription explique chaque champ manquant sans appeler le serveur', async () => {
  open('/inscription')
  await screen.findByLabelText('Prénom')
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'trop court' } })
  click('Créer mon compte')
  expect(await screen.findByText('Indiquez votre prénom.')).toBeDefined()
  expect(screen.getByText('Indiquez le nom de votre organisation.')).toBeDefined()
  expect(screen.getByText(/Il manque 5 caractères/)).toBeDefined()
  expect(screen.getByText('Acceptez les conditions pour créer un compte.')).toBeDefined()
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Prénom')))
  expect(calls).toEqual([])
})

test('l’inscription mène à la page de vérification', async () => {
  open('/inscription')
  await screen.findByLabelText('Prénom')
  fillSignUp()
  click('Créer mon compte')
  expect(await screen.findByRole('heading', { name: 'Vérifiez vos e-mails' })).toBeDefined()
  expect(screen.getByText('camille@example.com')).toBeDefined()
  expect(calls).toEqual([
    {
      url: '/api/account/sign-up',
      body: {
        name: 'Camille',
        organizationName: 'Fleurs',
        email: 'camille@example.com',
        password: 'une phrase assez longue',
        acceptTerms: true,
      },
    },
  ])
})

test('l’inscription signale un mot de passe issu d’une fuite', async () => {
  reply = { code: 422, status: 'password_leaked' }
  open('/inscription')
  await screen.findByLabelText('Prénom')
  fillSignUp('motdepassemotdepasse')
  click('Créer mon compte')
  expect(await screen.findByText(/fuite de données connue/)).toBeDefined()
})

test('l’inscription signale un nom d’organisation réservé', async () => {
  reply = { code: 422, status: 'organization_reserved' }
  open('/inscription')
  await screen.findByLabelText('Prénom')
  fillSignUp()
  click('Créer mon compte')
  expect(await screen.findByText(/Ce nom est réservé/)).toBeDefined()
})

test('le lien reçu confirme l’adresse', async () => {
  open('/verifier-email#token=abc.def')
  expect(await screen.findByRole('heading', { name: 'Votre adresse est confirmée' })).toBeDefined()
  expect(calls).toEqual([{ url: '/api/account/verify-email', body: { token: 'abc.def' } }])
})

test('un lien expiré permet d’en demander un autre', async () => {
  reply = { code: 400, status: 'invalid_link' }
  open('/verifier-email#token=abc')
  expect(await screen.findByRole('heading', { name: 'Ce lien n’est plus valable' })).toBeDefined()

  reply = { code: 200, status: 'ok' }
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'camille@example.com' } })
  click('Recevoir un nouveau lien')
  expect(await screen.findByText(/un nouveau lien vient de partir/)).toBeDefined()
})

async function signIn(password = 'une phrase assez longue') {
  fireEvent.change(await screen.findByLabelText('E-mail'), {
    target: { value: 'camille@example.com' },
  })
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: password } })
  click('Se connecter')
}

test('l’accueil passe par la connexion, puis s’ouvre et se referme', async () => {
  open('/')
  await signIn()
  expect(await screen.findByRole('heading', { name: 'Bonjour Camille' })).toBeDefined()
  click('Se déconnecter')
  expect(await screen.findByRole('heading', { name: 'Se connecter' })).toBeDefined()
})

test.each([
  ['invalid_credentials', 401, /incorrect/],
  ['sign_in_blocked', 429, /15 minutes/],
  ['email_not_verified', 403, /pas encore confirmée/],
])('la connexion explique le refus %s', async (status, code, message) => {
  reply = { code, status }
  open('/connexion')
  await signIn()
  expect((await screen.findByRole('alert')).textContent).toMatch(message)
})

test('une personne connectée ne revoit pas la page de connexion', async () => {
  signedIn = true
  open('/connexion')
  expect(await screen.findByRole('heading', { name: 'Bonjour Camille' })).toBeDefined()
})

test('une panne ne déconnecte pas, elle propose de réessayer', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 503 }))
  open('/')
  expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeDefined()
})

test('« mot de passe oublié » répond pareil pour tout le monde', async () => {
  open('/connexion')
  fireEvent.click(await screen.findByRole('link', { name: 'Mot de passe oublié ?' }))
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'camille@example.com' } })
  click('Recevoir le lien')
  expect(await screen.findByText(/Si un compte existe/)).toBeDefined()
})

test('le lien reçu permet de choisir un nouveau mot de passe', async () => {
  open('/nouveau-mot-de-passe#token=abc')
  const field = screen.getByLabelText('Nouveau mot de passe')
  fireEvent.change(field, { target: { value: 'une nouvelle phrase longue' } })
  click('Enregistrer')
  expect(await screen.findByRole('heading', { name: 'Mot de passe changé' })).toBeDefined()
  expect(calls).toEqual([
    {
      url: '/api/account/reset-password',
      body: { token: 'abc', password: 'une nouvelle phrase longue' },
    },
  ])
})

test('un lien déjà utilisé propose d’en demander un autre', async () => {
  reply = { code: 400, status: 'invalid_link' }
  open('/nouveau-mot-de-passe#token=abc')
  const field = screen.getByLabelText('Nouveau mot de passe')
  fireEvent.change(field, { target: { value: 'une nouvelle phrase longue' } })
  click('Enregistrer')
  expect(await screen.findByRole('link', { name: 'Recevoir un nouveau lien' })).toBeDefined()
})

test('« Mon compte » signale un mauvais mot de passe actuel', async () => {
  signedIn = true
  reply = { code: 403, status: 'invalid_credentials' }
  open('/compte')
  fireEvent.change(await screen.findByLabelText('Mot de passe actuel'), { target: { value: 'non' } })
  fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), {
    target: { value: 'une nouvelle phrase longue' },
  })
  click('Changer le mot de passe')
  expect(await screen.findByText('Ce n’est pas votre mot de passe actuel.')).toBeDefined()
})

test('supprimer le compte demande une confirmation et le mot de passe', async () => {
  signedIn = true
  open('/compte')
  expect(screen.queryByRole('button', { name: 'Supprimer définitivement' })).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: 'Je veux supprimer mon compte' }))
  click('Supprimer définitivement')
  expect(await screen.findByText('Indiquez votre mot de passe pour confirmer.')).toBeDefined()
  expect(calls).toEqual([])
})

test('changer de page place le lecteur d’écran sur le nouveau titre', async () => {
  open('/connexion')
  const first = await screen.findByRole('heading', { level: 1 })
  expect(document.activeElement).not.toBe(first)
  fireEvent.click(screen.getByRole('link', { name: 'Créer un compte' }))
  const next = await screen.findByRole('heading', { level: 1, name: 'Créer un compte' })
  await waitFor(() => expect(document.activeElement).toBe(next))
})

test('la page des comptes reste cachée sans le droit de les consulter', async () => {
  signedIn = true
  open('/comptes')
  expect(await screen.findByRole('link', { name: 'Revenir à l’accueil' })).toBeDefined()
  expect(screen.queryByRole('link', { name: 'Comptes' })).toBeNull()
})

test('un ADMIN choisit les claims un par un pour chaque rôle', async () => {
  signedIn = true
  claims = ['ACCOUNT:READ']
  open('/')
  fireEvent.click(await screen.findByRole('link', { name: 'Comptes' }))
  const agents = within(await screen.findByRole('group', { name: 'Agents', hidden: true }))
  fireEvent.click(agents.getByLabelText('Créer'))
  fireEvent.click(screen.getByLabelText('Tout cocher : Espaces de travail'))
  fireEvent.click(screen.getByText('Enregistrer les droits'))
  expect(await screen.findByText('Les droits sont enregistrés.')).toBeDefined()

  // ADMIN a tout : les claims n'ont plus à être choisis, mais ne sont pas perdus.
  fireEvent.click(screen.getByLabelText(/^Administrateur/))
  expect(screen.queryByLabelText('Consulter')).toBeNull()
  fireEvent.click(screen.getByText('Enregistrer les droits'))
  const roles = [
    { name: 'AGENT', claims: ['READ'] },
    { name: 'WORKSPACE', claims: ['CREATE', 'READ'] },
  ]
  await waitFor(() =>
    expect(calls).toEqual([
      { url: '/api/accounts/1/roles', body: { roles } },
      { url: '/api/accounts/1/roles', body: { roles: [...roles, { name: 'ADMIN', claims: [] }] } },
    ]),
  )
})

test('ajouter un compte ne demande qu’un e-mail, et peut s’annuler', async () => {
  signedIn = true
  claims = ['ACCOUNT:READ', 'ACCOUNT:CREATE']
  open('/comptes')
  const field = await screen.findByLabelText('E-mail de la personne')
  expect(screen.getByText(/Id : org-1/)).toBeDefined()
  fireEvent.change(field, { target: { value: 'zoe' } })
  click('Envoyer le lien')
  expect(await screen.findByText(/adresse e-mail complète/)).toBeDefined()
  expect(calls).toEqual([])

  fireEvent.change(field, { target: { value: 'zoe@example.com' } })
  click('Envoyer le lien')
  expect(await screen.findByText('Un e-mail vient de partir vers zoe@example.com.')).toBeDefined()
  click('Annuler l’ajout de hugo@example.com')
  await waitFor(() =>
    expect(calls).toEqual([
      { url: '/api/invitations', body: { email: 'zoe@example.com' } },
      { url: '/api/invitations/9', body: 'DELETE' },
    ]),
  )
})

test('un compte sans aucun droit apprend qu’il attend un administrateur', async () => {
  signedIn = true
  claims = []
  open('/')
  expect(await screen.findByText(/Un administrateur doit encore vous donner vos droits/)).toBeDefined()
})

test('la personne invitée voit l’organisation et active son compte', async () => {
  open('/invitation#token=abc')
  expect(await screen.findByText('Fleurs')).toBeDefined()
  click('Activer mon compte')
  expect(await screen.findByText('Indiquez votre prénom.')).toBeDefined()
  fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Léa' } })
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'une phrase assez longue' } })
  fireEvent.click(screen.getByRole('checkbox'))
  click('Activer mon compte')
  expect(await screen.findByRole('heading', { name: 'Votre compte est prêt' })).toBeDefined()
  expect(calls).toEqual([
    {
      url: '/api/account/accept-invitation',
      body: { token: 'abc', name: 'Léa', password: 'une phrase assez longue', acceptTerms: true },
    },
  ])
})

test('une invitation expirée explique quoi faire', async () => {
  reply = { code: 400, status: 'invalid_link' }
  open('/invitation#token=abc')
  expect(await screen.findByRole('heading', { name: 'Ce lien n’est plus valable' })).toBeDefined()
})

test('« Mon compte » montre les droits en lecture seule', async () => {
  signedIn = true
  roles = [
    { name: 'ADMIN', label: 'Administrateur', claims: [] },
    { name: 'AGENT', label: 'Agents', claims: ['CREATE', 'READ'] },
  ]
  open('/compte')
  expect(await screen.findByText('Tous les droits dans votre organisation')).toBeDefined()
  expect(screen.getByText('Agents').nextSibling?.textContent).toBe('Consulter, Créer')
  expect(screen.queryByRole('checkbox')).toBeNull()
})

test('« Mon compte » explique l’absence de droits', async () => {
  signedIn = true
  open('/compte')
  expect(await screen.findByText(/Aucun droit pour l’instant/)).toBeDefined()
})

const allWorkspaceClaims = ['READ', 'CREATE', 'WRITE', 'DELETE'].map((claim) => `WORKSPACE:${claim}`)

test('sans READ, les espaces de travail restent cachés', async () => {
  signedIn = true
  claims = ['WORKSPACE:CREATE', 'WORKSPACE:WRITE']
  open('/espaces')
  expect(await screen.findByRole('link', { name: 'Revenir à l’accueil' })).toBeDefined()
  expect(screen.queryByRole('link', { name: 'Espaces de travail' })).toBeNull()
})

const spaceNames = () => [...document.querySelectorAll('.space-link')].map((link) => link.textContent)

test('READ seul montre l’arborescence et le contenu, sans aucune action', async () => {
  signedIn = true
  claims = ['WORKSPACE:READ']
  open('/')
  fireEvent.click(await screen.findByRole('link', { name: 'Espaces de travail' }))
  // Le premier espace est ouvert, et ce qu'il contient est affiché à droite.
  expect(await screen.findByRole('heading', { level: 2, name: 'Clients' })).toBeDefined()
  expect(spaceNames()).toEqual(['Clients', 'Dupont', 'Dossier 2', 'Dossier 10'])
  expect(screen.queryByRole('button', { name: /Actions sur/ })).toBeNull()
  expect(screen.queryByRole('button', { name: '+ Ajouter un espace' })).toBeNull()

  fireEvent.click(screen.getByRole('link', { name: /^Dupont ?Aucun sous-espace/ }))
  expect(await screen.findByRole('heading', { level: 2, name: 'Dupont' })).toBeDefined()
  expect(screen.getByRole('navigation', { name: 'Espaces parents' }).textContent).toBe('Clients')
  click('Sous-espaces de Clients')
  expect(spaceNames()).not.toContain('Dupont')
})

test.each([
  ['WORKSPACE:CREATE', ['Créer un espace enfant']],
  ['WORKSPACE:WRITE', ['Modifier']],
  ['WORKSPACE:DELETE', ['Supprimer']],
  ['AGENT:CREATE', ['Créer un agent Bientôt']],
])('le claim %s ne montre que ses actions', async (claim, expected) => {
  signedIn = true
  claims = ['WORKSPACE:READ', claim]
  open('/espaces')
  fireEvent.click(await screen.findByRole('button', { name: 'Actions sur Clients' }))
  const submenu = within(screen.getByRole('group', { name: 'Actions sur Clients' }))
  expect(submenu.getAllByRole('button').map(({ textContent }) => textContent)).toEqual(expected)
  expect(screen.queryByRole('button', { name: '+ Ajouter un espace' }) !== null).toBe(claim === 'WORKSPACE:CREATE')
})

test('créer, modifier et supprimer un espace', async () => {
  signedIn = true
  claims = allWorkspaceClaims
  open('/espaces')
  fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un espace' }))
  click('Créer l’espace')
  expect(await screen.findByText('Indiquez un nom.')).toBeDefined()
  fireEvent.change(screen.getByLabelText('Nom de l’espace'), { target: { value: ' Projets ' } })
  workspaces = [...workspaces, { id: 'w5', parentId: null, name: 'Projets' }]
  click('Créer l’espace')
  expect(await screen.findByText('L’espace « Projets » est créé.')).toBeDefined()
  expect(await screen.findByRole('heading', { level: 2, name: 'Projets' })).toBeDefined()
  await waitFor(() => expect(document.activeElement?.textContent).toBe('Projets'))

  const choose = (space: string, action: string) => {
    click(`Actions sur ${space}`)
    click(action)
  }
  // Un espace ne peut aller ni en lui-même, ni dans ce qu'il contient.
  // L'action choisie sur un autre espace l'affiche aussi.
  choose('Clients', 'Modifier')
  expect(await screen.findByRole('heading', { level: 2, name: 'Clients' })).toBeDefined()
  const places = within(await screen.findByLabelText('Emplacement')).getAllByRole('option')
  expect(places.map(({ textContent }) => textContent)).toEqual([
    'Aucun espace parent',
    'Dossier 2',
    'Dossier 10',
    'Projets',
  ])
  // Sans changement, rien n'est envoyé.
  click('Enregistrer')
  await waitFor(() => expect(document.activeElement?.id).toBe('menu-w1'))
  choose('Clients', 'Modifier')
  fireEvent.change(screen.getByLabelText('Nom de l’espace'), { target: { value: 'Prospects' } })
  click('Enregistrer')
  expect(await screen.findByText('L’espace « Prospects » est modifié.')).toBeDefined()

  choose('Dupont', 'Modifier')
  fireEvent.change(await screen.findByLabelText('Emplacement'), { target: { value: '' } })
  click('Enregistrer')
  expect(await screen.findByText('L’espace « Dupont » est modifié.')).toBeDefined()

  choose('Clients', 'Créer un espace enfant')
  fireEvent.change(await screen.findByLabelText('Nom de l’espace'), { target: { value: 'Durand' } })
  click('Créer l’espace')
  expect(await screen.findByText('L’espace « Durand » est créé.')).toBeDefined()

  choose('Clients', 'Supprimer')
  expect(await screen.findByText(/et son sous-espace/)).toBeDefined()
  workspaces = workspaces.filter(({ id }) => id !== 'w1' && id !== 'w2')
  click('Supprimer définitivement')
  expect(await screen.findByText('L’espace « Clients » est supprimé.')).toBeDefined()
  expect(await screen.findByRole('heading', { level: 2, name: 'Dossier 2' })).toBeDefined()
  expect(calls).toEqual([
    { url: '/api/workspaces', body: { name: 'Projets', parentId: null } },
    { url: '/api/workspaces/w1', body: { name: 'Prospects' } },
    { url: '/api/workspaces/w2', body: { parentId: null } },
    { url: '/api/workspaces', body: { name: 'Durand', parentId: 'w1' } },
    { url: '/api/workspaces/w1?withChildren=true', body: 'DELETE' },
  ])
})

test('le menu d’actions se ferme avec Échap ou en le quittant', async () => {
  signedIn = true
  claims = allWorkspaceClaims
  open('/espaces')
  const toggle = await screen.findByRole('button', { name: 'Actions sur Dupont' })
  fireEvent.click(toggle)
  expect(document.activeElement?.textContent).toBe('Créer un espace enfant')
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.queryByRole('button', { name: 'Modifier' })).toBeNull()
  expect(document.activeElement).toBe(toggle)

  fireEvent.click(toggle)
  act(() => screen.getByRole('link', { name: 'Clients' }).focus())
  expect(screen.queryByRole('button', { name: 'Modifier' })).toBeNull()
})

test('un nom déjà pris est expliqué sans fermer le formulaire', async () => {
  signedIn = true
  claims = allWorkspaceClaims
  reply = { code: 409, status: 'name_taken' }
  open('/espaces')
  fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un espace' }))
  fireEvent.change(screen.getByLabelText('Nom de l’espace'), { target: { value: 'Clients' } })
  click('Créer l’espace')
  expect(await screen.findByText('Un espace porte déjà ce nom à cet endroit.')).toBeDefined()
  expect(screen.getByLabelText<HTMLInputElement>('Nom de l’espace').value).toBe('Clients')
})

test('le sélecteur d’organisation n’existe que pour qui peut en changer', async () => {
  signedIn = true
  claims = allWorkspaceClaims
  open('/espaces')
  await screen.findByRole('link', { name: 'Clients' })
  expect(screen.queryByLabelText('Organisation affichée')).toBeNull()
})

test('changer d’organisation change les espaces, et le choix s’efface à la déconnexion', async () => {
  signedIn = true
  claims = allWorkspaceClaims
  organizations = [
    { id: 'org-1', name: 'Fleurs' },
    { id: '0000-aaaaaaaa', name: 'Pain' },
    { id: '0000-bbbbbbbb', name: 'Pain' },
  ]
  open('/espaces')
  await screen.findByRole('link', { name: 'Clients' })
  const select = screen.getByLabelText<HTMLSelectElement>('Organisation affichée')
  expect([...select.options].map(({ text }) => text)).toEqual(['Fleurs', 'Pain (…aaaaaaaa)', 'Pain (…bbbbbbbb)'])
  fireEvent.change(select, { target: { value: '0000-bbbbbbbb' } })
  expect(screen.queryByText('Clients')).toBeNull()
  expect(await screen.findByRole('heading', { name: 'Aucun espace de travail' })).toBeDefined()
  expect(screen.getByText(/Id : 0000-bbbbbbbb/)).toBeDefined()
  expect(sessionStorage).toHaveLength(1)

  click('Se déconnecter')
  await screen.findByRole('heading', { name: 'Se connecter' })
  expect(sessionStorage).toHaveLength(0)
})

test('les zones des agents n’apparaissent qu’avec le droit de les consulter', async () => {
  signedIn = true
  claims = ['WORKSPACE:READ', 'AGENT:READ']
  open('/espaces')
  expect(await screen.findByRole('heading', { name: 'À valider' })).toBeDefined()
  expect(screen.getByText('Aucun agent en scène')).toBeDefined()
  expect(screen.getByRole('heading', { name: 'Aujourd’hui' })).toBeDefined()
  cleanup()

  claims = ['WORKSPACE:READ']
  open('/espaces')
  expect(await screen.findByRole('link', { name: /^Dupont ?Aucun sous-espace/ })).toBeDefined()
  expect(screen.queryByText(/agent|À valider|Aujourd’hui/)).toBeNull()
})

test('l’en-tête montre la section en cours et le prénom', async () => {
  signedIn = true
  claims = ['WORKSPACE:READ', 'ACCOUNT:READ']
  open('/espaces')
  const menu = within(await screen.findByRole('navigation', { name: 'Menu principal' }))
  const current = () => menu.getAllByRole('link', { current: 'page' }).map(({ textContent }) => textContent)
  expect(current()).toEqual(['Espaces de travail'])
  expect(menu.getByText('Camille')).toBeDefined()
  expect(screen.getByRole('heading', { level: 1, name: /Fleurs$/ })).toBeDefined()
  fireEvent.click(menu.getByRole('link', { name: 'Comptes' }))
  await waitFor(() => expect(current()).toEqual(['Comptes']))
  fireEvent.click(menu.getByRole('link', { name: 'Mon compte' }))
  await waitFor(() => expect(current()).toEqual(['Mon compte']))
})

test.each(['/espaces', '/comptes', '/compte', '/conditions'])(
  'se déconnecter depuis %s mène à la connexion, puis à l’accueil',
  async (path) => {
    signedIn = true
    claims = ['WORKSPACE:READ', 'ACCOUNT:READ']
    open(path)
    fireEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }))
    expect(await screen.findByRole('heading', { name: 'Se connecter' })).toBeDefined()
    expect(screen.queryByText('Camille')).toBeNull()
    await signIn()
    expect(await screen.findByRole('heading', { name: 'Bonjour Camille' })).toBeDefined()
  },
)
