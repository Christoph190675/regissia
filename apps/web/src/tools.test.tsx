import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'
import type { Assistant, AssistantConnector, ConnectorChoice } from './assistants.ts'
import type { Run } from './components/RunPanel.tsx'
import { announceLink, type AssistantTool, type ManagedTool, type RunAction, type ToolAccount } from './tools.ts'

type Answer = { code?: number; body: object }
let calls: { method: string; url: string; body: unknown }[]
/** Réponse à une demande, par « MÉTHODE adresse ». */
let replies: Record<string, Answer | (() => Answer)>
let claims: string[]
let roles: { name: string; label: string; claims: string[] }[]
let tools: Partial<ManagedTool>[]
let accounts: ToolAccount[]
let connectors: ConnectorChoice[]
let assistant: Assistant
let runs: Run[]
let recent: object[]
const go = vi.fn()

const all = ['READ', 'CREATE', 'WRITE', 'DELETE', 'EXPORT'].map((claim) => `ASSISTANT:${claim}`)
const admin = [{ name: 'ADMIN', label: 'Administrateur', claims: [] }]
const icon = '<svg xmlns="http://www.w3.org/2000/svg"/>'
const notion: ManagedTool = {
  id: 'notion',
  name: 'Notion',
  company: 'Notion Labs',
  icon,
  summary: 'Lire vos pages.',
  onlyWith: null,
  similar: [],
  active: true,
  configured: true,
  assistants: 2,
  accounts: 1,
}
const gmail: ManagedTool = { ...notion, id: 'gmail', name: 'Gmail', company: 'Google', summary: 'Lire vos mails.', assistants: 0, accounts: 0 }
const reserved: ManagedTool = { ...gmail, id: 'reserve', name: 'Réservé', onlyWith: [{ provider: 'anthropic', app: 'Claude' }], similar: ['gmail'] }
const claude: AssistantConnector = {
  id: 'c1',
  name: 'Boutique',
  provider: 'anthropic',
  app: 'Claude',
  company: 'Anthropic',
  icon: null,
  installed: false,
  notice: null,
  modelLabel: 'Claude Essai',
  status: 'connected',
  usesTools: true,
}
const chatgpt = { ...claude, id: 'c2', name: 'Atelier', provider: 'openai', app: 'ChatGPT' }
const simple = { ...claude, id: 'c3', name: 'Simple', provider: 'fictive', app: 'Fictive', usesTools: false }
const given = (tool: ManagedTool, change: Partial<AssistantTool> = {}): AssistantTool => ({
  tool: tool.id,
  name: tool.name,
  icon,
  company: tool.company,
  mode: 'read',
  available: true,
  compatible: true,
  reason: null,
  onlyWith: tool.onlyWith,
  account: 'linked',
  ...change,
})
const linked = (tool: ManagedTool, change: Partial<ToolAccount> = {}): ToolAccount => ({
  tool: tool.id,
  name: tool.name,
  icon,
  label: null,
  status: 'linked',
  linkedAt: '2026-12-30T10:00:00Z',
  ...change,
})
const run: Run = {
  id: 'r1',
  author: 'Camille',
  mine: true,
  connectorName: 'Boutique',
  app: 'Claude',
  company: 'Anthropic',
  icon: null,
  modelLabel: 'Claude Essai',
  request: 'Un brouillon pour Léa',
  status: 'running',
  failure: null,
  answer: null,
  filesSkipped: 0,
  createdAt: '2026-12-30T10:00:00Z',
  finishedAt: null,
  files: [],
  actions: [],
}
const read: RunAction = {
  id: 'x1',
  tool: 'gmail',
  toolName: 'Gmail',
  icon,
  actionTitle: 'Chercher des mails',
  changes: false,
  content: null,
  status: 'done',
  createdAt: '2026-12-30T10:00:10Z',
  deadline: null,
}
const draft: RunAction = {
  ...read,
  id: 'x2',
  actionTitle: 'Créer un brouillon',
  changes: true,
  content: { to: ['lea@example.com'], body: 'Bonjour Léa,\n<b>à demain</b>\u202E' },
  status: 'waiting',
  createdAt: '2026-12-30T10:00:20Z',
  deadline: '2026-12-30T10:15:20Z',
}

beforeEach(() => {
  calls = []
  replies = {}
  claims = ['WORKSPACE:READ', ...all]
  roles = []
  tools = [notion, gmail]
  accounts = []
  connectors = [claude, chatgpt, simple]
  assistant = {
    id: 'a1',
    name: 'Accueil',
    description: 'Répond aux clients',
    workspace: { id: 'w1', name: 'Clients' },
    context: { text: '', complete: true },
    competences: [{ id: 's1', name: 'Répondre', description: 'Au besoin', complete: true }],
    tools: [],
    connector: claude,
    upload: { state: 'up_to_date', uploadedAt: '2026-12-26T09:00:00Z' },
  }
  runs = []
  recent = []
  go.mockClear()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  vi.stubGlobal('scrollTo', () => {})
  const organization = { id: 'org-1', name: 'Fleurs' }
  const reads: [RegExp, () => object][] = [
    [/^\/api\/account\/me$/, () => ({ user: { name: 'Camille', email: 'camille@example.com', organization, roles, claims } })],
    [/^\/api\/workspaces$/, () => ({ organization, workspaces: [{ id: 'w1', parentId: null, name: 'Clients', assistants: 1, description: '', icon: 'folder', color: 'plum' }] })],
    [/context$/, () => ({ context: { answers: {}, inherited: { identity: [], audience: [], priority: [] }, instructions: '', correctedFrom: null, outdated: false, complete: true } })],
    [/workspaces\/w1\/assistants$/, () => ({ assistants: [] })],
    [/workspaces\/w1\/runs\?since=/, () => ({ runs: recent })],
    [/assistants\/a1$/, () => ({ organization, assistant })],
    [/assistants\/a1\/runs$/, () => ({ runs })],
    [/competences$/, () => ({ organization, competences: assistant.competences })],
    [/connectors\/choices$/, () => ({ connectors })],
    [/connectors$/, () => ({ organization, connectors })],
    [/components$/, () => ({ organization, components: [] })],
    [/api\/tools$/, () => ({ organization, tools })],
    [/tool-accounts$/, () => ({ accounts })],
  ]
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const known = method === 'GET' && !replies[`GET ${url}`] && reads.find(([pattern]) => pattern.test(url))
    if (known) return Response.json({ status: 'ok', ...known[1]() })
    const body = init.body instanceof FormData ? [...init.body] : init.body && JSON.parse(String(init.body))
    calls.push({ method, url, body })
    const reply = replies[`${method} ${url}`]
    const { code = 200, body: answer } = (typeof reply === 'function' ? reply() : reply) ?? { body: { status: 'ok' } }
    return Response.json(answer, { status: code })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
const openAssistant = async () => {
  open('/espaces/w1/assistants/a1')
  await screen.findByRole('heading', { level: 1, name: 'Accueil' })
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
/** Dans le choix des outils, et non dans le lancement, qui reste affiché à côté. */
const picked = async (name: RegExp) => within(await screen.findByRole('list', { name: 'Outils' })).findByRole<HTMLInputElement>('checkbox', { name })
const box = (name: RegExp) => screen.findByRole<HTMLInputElement>('checkbox', { name })
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const refusal = (code: number, status: string, more = {}): Answer => ({ code, body: { status, ...more } })
const toggle = (summary: HTMLElement) => {
  const details = summary.closest('details')!
  details.open = true
  fireEvent(details, new Event('toggle'))
}

// Outils de l'organisation

test('un ADMIN active un outil après avoir lu ce qui sera transmis, et à qui', async () => {
  roles = admin
  tools = [{ ...notion, active: false, assistants: 0, accounts: 0 }, { ...gmail, active: false, configured: false }]
  replies['PUT /api/tools/notion'] = () => {
    tools = [notion, gmail]
    return { body: { status: 'ok' } }
  }
  open('/outils')
  expect(await screen.findAllByText('Inactif')).toHaveLength(2)
  expect(screen.getByRole('link', { name: 'Outils' })).toBeDefined()
  expect(screen.getByText(/ne peut pas encore être activé/)).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Activer Gmail' })).toBeNull()
  click('Activer Notion')
  expect(screen.getByText(/est envoyé à son IA/)).toBeDefined()
  expect(screen.getByText(/Notion Labs reçoit/)).toBeDefined()
  expect(calls).toEqual([])
  click('Activer Notion')
  expect(await screen.findByText(/Notion est actif/)).toBeDefined()
  expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual(['PUT /api/tools/notion'])
})

test('désactiver annonce les assistants et les comptes concernés', async () => {
  roles = admin
  open('/outils')
  fireEvent.click(await screen.findByRole('button', { name: 'Désactiver Notion' }))
  expect(screen.getAllByText(/2 assistants l’utilisent, et un compte est relié/)).toHaveLength(2)
  replies['DELETE /api/tools/notion'] = refusal(503, 'panne')
  click('Désactiver Notion')
  expect((await screen.findByRole('alert')).textContent).toContain('ne répond pas')
  delete replies['DELETE /api/tools/notion']
  click('Désactiver Notion')
  expect(await screen.findByText('Notion est désactivé.')).toBeDefined()
})

test('sans le rôle ADMIN, la page « Outils » est cachée', async () => {
  open('/outils')
  expect(await screen.findByRole('heading', { level: 1, name: 'Cette page n’existe pas' })).toBeDefined()
  expect(screen.queryByRole('link', { name: 'Outils' })).toBeNull()
})

// Comptes reliés

test('la liaison conduit à la page de l’application', async () => {
  vi.stubGlobal('location', { ...window.location, assign: go })
  replies['POST /api/tool-accounts/notion/link'] = refusal(502, 'tool_unavailable')
  open('/outils/relier/notion')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Notion ne répond pas pour le moment. Réessayez dans quelques minutes.'))
  replies['POST /api/tool-accounts/notion/link'] = { body: { status: 'ok', url: 'https://notion.test/accord' } }
  click('Réessayer')
  await waitFor(() => expect(go).toHaveBeenCalledWith('https://notion.test/accord'))
  expect(window.opener).toBeNull()
})

test('au retour, la liaison se termine une seule fois et l’adresse ne garde aucun code', async () => {
  window.history.replaceState(null, '', '/outils/retour?state=abc&code=secret')
  replies['POST /api/tool-accounts/finish'] = { body: { status: 'ok', tool: 'notion' } }
  open('/outils/retour')
  expect(await screen.findByRole('heading', { level: 1, name: 'Votre compte est relié' })).toBeDefined()
  expect(calls).toEqual([{ method: 'POST', url: '/api/tool-accounts/finish', body: { state: 'abc', code: 'secret' } }])
  expect(window.location.href).not.toContain('secret')
})

test.each([
  ['access_denied', 422, /pas donné votre accord à Notion/],
  ['missing_scope', 422, /laissez cochées toutes les cases/],
  ['link_expired', 410, /a expiré/],
])('un retour refusé (%s) est expliqué, et peut être recommencé', async (status, code, text) => {
  window.history.replaceState(null, '', '/outils/retour?state=abc&error=access_denied')
  replies['POST /api/tool-accounts/finish'] = refusal(code, status, status === 'link_expired' ? {} : { tool: 'notion' })
  open('/outils/retour')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(text))
  const again = status === 'link_expired' ? ['Voir mes comptes reliés', '/compte'] : ['Recommencer', '/outils/relier/notion']
  expect(screen.getByRole('link', { name: again[0]! }).getAttribute('href')).toBe(again[1])
})

test('une page de retour ouverte sans réponse n’envoie rien', async () => {
  open('/outils/retour')
  expect(await screen.findByText(/a expiré/)).toBeDefined()
  expect(calls).toEqual([])
})

test('« Mes comptes reliés » montre le compte, la date et l’état, et permet de relier les autres', async () => {
  accounts = [linked(gmail, { label: 'camille@example.org', status: 'to_relink' })]
  open('/compte')
  expect(await screen.findByText('camille@example.org')).toBeDefined()
  expect(screen.getByText('À relier de nouveau')).toBeDefined()
  expect(screen.getByText('le 30 décembre 2026')).toBeDefined()
  const link = screen.getByRole('link', { name: 'Relier de nouveau mon compte Gmail (nouvel onglet)' })
  expect([link.getAttribute('href'), link.getAttribute('target')]).toEqual(['/outils/relier/gmail', '_blank'])
  expect(await screen.findByRole('link', { name: 'Relier mon compte Notion (nouvel onglet)' })).toBeDefined()
})

test('retirer un compte demande confirmation, et dit où l’annuler s’il le faut', async () => {
  accounts = [linked(notion)]
  replies['DELETE /api/tool-accounts/notion'] = () => {
    accounts = []
    return { body: { status: 'ok', revoked: false, manageUrl: 'https://notion.test/acces' } }
  }
  open('/compte')
  fireEvent.click(await screen.findByRole('button', { name: 'Retirer le compte Notion' }))
  expect(calls).toEqual([])
  click('Retirer ce compte')
  expect((await screen.findByRole('link', { name: /l’annuler là-bas/ })).getAttribute('href')).toBe('https://notion.test/acces')
  expect(await screen.findByRole('link', { name: /^Relier mon compte Notion/ })).toBeDefined()
})

test('sans le droit de lancer, la personne retire encore un compte mais n’en relie pas', async () => {
  claims = ['ASSISTANT:READ']
  accounts = [linked(notion, { status: 'to_relink' })]
  open('/compte')
  expect(await screen.findByRole('button', { name: 'Retirer le compte Notion' })).toBeDefined()
  expect(screen.queryByRole('link', { name: /^Relier/ })).toBeNull()
})

// Outils d'un assistant

test('donner un outil : consultation seule au départ, réglage et actions à lire', async () => {
  accounts = [linked(notion)]
  replies['GET /api/tool-accounts/notion/actions'] = refusal(502, 'tool_unavailable')
  await openAssistant()
  click('Ajouter ou retirer des outils')
  fireEvent.click(await picked(/^Notion/))
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Consulter seulement' }).checked).toBe(true)
  toggle(await screen.findByText('Lire ses actions'))
  expect(await screen.findByText(/Notion ne répond pas/)).toBeDefined()
  replies['GET /api/tool-accounts/notion/actions'] = {
    body: { status: 'ok', actions: [{ name: 'a', title: 'Chercher', description: '', changes: false }, { name: 'b', title: 'Écrire', description: '', changes: true }] },
  }
  click('Réessayer')
  expect((await screen.findByText('Chercher')).textContent).toBe('Chercher Consulte')
  expect(screen.getByText('Écrire').textContent).toBe('Écrire Modifie')
  fireEvent.click(screen.getByRole('radio', { name: 'Consulter et modifier avec mon accord' }))
  calls = []
  click('Enregistrer')
  expect(await screen.findByText('L’assistant est modifié.')).toBeDefined()
  expect(calls).toEqual([{ method: 'PATCH', url: '/api/assistants/a1', body: { tools: [{ tool: 'notion', mode: 'approve' }] } }])
})

test('une personne qui consulte voit les outils et leur réglage, sans pouvoir les changer', async () => {
  claims = ['WORKSPACE:READ', 'ASSISTANT:READ']
  assistant.tools = [given(notion), given(gmail, { mode: 'approve' })]
  await openAssistant()
  const section = screen.getByRole('region', { name: 'Ses outils' })
  expect(within(section).getByText('Consulte seulement')).toBeDefined()
  expect(within(section).getByText('Consulte, et modifie avec l’accord de la personne')).toBeDefined()
  expect(within(section).queryByRole('button')).toBeNull()
})

test('un outil désactivé est signalé, et peut être retiré', async () => {
  assistant.tools = [given(notion, { available: false })]
  tools = [gmail]
  await openAssistant()
  expect(screen.getByText(/^Indisponible/)).toBeDefined()
  click('Ajouter ou retirer des outils')
  fireEvent.click(await picked(/^Notion/))
  expect(within(screen.getByRole('list', { name: 'Outils' })).queryByRole('checkbox', { name: /^Notion/ })).toBeNull()
  click('Enregistrer')
  await screen.findByText('L’assistant est modifié.')
  expect(calls.at(-1)!.body).toEqual({ tools: [] })
})

test('sans outil actif, un ADMIN est conduit à la page « Outils »', async () => {
  roles = admin
  tools = [{ ...notion, active: false }]
  await openAssistant()
  click('Ajouter ou retirer des outils')
  expect(await screen.findByText(/n’a pas encore activé d’outil/)).toBeDefined()
  expect(screen.getAllByRole('link', { name: 'Outils' }).map((link) => link.getAttribute('href'))).toEqual(['/outils', '/outils'])
})

test('au-delà de 5 outils, les autres ne peuvent plus être cochés', async () => {
  tools = Array.from({ length: 6 }, (_, index) => ({ ...notion, id: `o${index}`, name: `Outil ${index}` }))
  assistant.tools = tools.slice(0, 5).map((tool) => given(tool as ManagedTool))
  await openAssistant()
  click('Ajouter ou retirer des outils')
  const last = await picked(/^Outil 5/)
  expect(last.disabled).toBe(true)
  fireEvent.click(await picked(/^Outil 0/))
  expect(last.disabled).toBe(false)
})

// Compatibilité

test.each([
  ['un outil réservé à une autre IA', () => chatgpt, 'Disponible uniquement avec Claude.', false],
  ['une IA sans outils', () => simple, 'L’IA ou le modèle de ce connecteur n’utilise pas d’outils.', true],
])('%s est grisé avec la raison', async (_name, connector, reason, gmailDisabled) => {
  tools = [reserved, gmail]
  assistant.connector = connector()
  await openAssistant()
  click('Ajouter ou retirer des outils')
  await screen.findAllByText(reason)
  expect((await picked(/^Réservé/)).disabled).toBe(true)
  expect((await picked(/^Gmail/)).disabled).toBe(gmailDisabled)
})

test('sans connecteur, tous les outils actifs sont proposés', async () => {
  tools = [reserved, gmail]
  assistant.connector = null
  await openAssistant()
  click('Ajouter ou retirer des outils')
  expect((await picked(/^Réservé/)).disabled).toBe(false)
})

test('changer de connecteur nomme les outils perdus et propose un équivalent', async () => {
  tools = [reserved, gmail]
  assistant.tools = [given(reserved, { mode: 'approve' })]
  await openAssistant()
  click('Modifier l’assistant')
  await screen.findByRole('option', { name: /^Atelier/ })
  expect(screen.queryByText(/ne pourra pas utiliser/)).toBeNull()
  type('Connecteur (facultatif)', 'c2')
  expect(await screen.findByText(/ne pourra pas utiliser Réservé/)).toBeDefined()
  click('Le remplacer par Gmail')
  expect(screen.queryByText(/ne pourra pas utiliser/)).toBeNull()
  // Avec une IA sans outils, aucun équivalent ne convient. L'outil reste choisi.
  type('Connecteur (facultatif)', 'c3')
  expect(await screen.findByText(/ne pourra pas utiliser Gmail/)).toBeDefined()
  expect(screen.queryByRole('button', { name: /^Le remplacer/ })).toBeNull()
  click('Continuer')
  await box(/^Répondre/)
  click('Continuer')
  expect((await picked(/^Gmail/)).checked).toBe(true)
  click('Enregistrer')
  await screen.findByText('L’assistant est modifié.')
  expect(calls.at(-1)!.body).toEqual({ connectorId: 'c3', tools: [{ tool: 'gmail', mode: 'approve' }] })
})

test('changer de modèle dit combien d’assistants perdent leurs outils', async () => {
  roles = admin
  connectors = [{ ...claude, model: 'grand', keyHint: '1234', checkedAt: '2026-12-26T10:00:00Z', assistants: 3, assistantsWithTools: 2 } as ConnectorChoice]
  replies['POST /api/connectors/models'] = {
    body: { status: 'ok', models: [{ id: 'grand', label: 'Grand', usesTools: true }, { id: 'petit', label: 'Petit', usesTools: false }] },
  }
  open('/connecteurs')
  fireEvent.click(await screen.findByRole('button', { name: 'Modifier' }))
  await screen.findByRole('option', { name: 'Petit' })
  expect(screen.queryByText(/perdront/)).toBeNull()
  type('Modèle', 'petit')
  expect(screen.getByText(/2 assistants perdront l’usage des leurs/)).toBeDefined()
})

// Lancement

test('le lancement nomme les outils, en prévient, et respecte ceux qui sont décochés', async () => {
  assistant.tools = [given(notion), given(gmail, { mode: 'approve' })]
  await openAssistant()
  expect(screen.getByText(/est envoyé à Anthropic.*visible des membres.*coûte plus cher/)).toBeDefined()
  fireEvent.click(await box(/^Notion/))
  type('Votre demande', 'Cherche le mail de Léa')
  click('Lancer l’assistant')
  await waitFor(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toEqual([['request', 'Cherche le mail de Léa'], ['tools', 'gmail']])
})

test('un compte se relie sans perdre la saisie', async () => {
  assistant.tools = [given(notion, { account: null })]
  await openAssistant()
  type('Votre demande', 'Ma longue demande')
  expect((await box(/^Notion/)).disabled).toBe(true)
  expect(screen.getByText('Votre compte n’est pas relié. L’assistant travaillera sans Notion.')).toBeDefined()
  expect(screen.getByRole('link', { name: 'Relier mon compte Notion (nouvel onglet)' }).getAttribute('target')).toBe('_blank')
  assistant = { ...assistant, tools: [given(notion)] }
  announceLink()
  await waitFor(async () => expect((await box(/^Notion/)).checked).toBe(true))
  expect(screen.getByLabelText<HTMLTextAreaElement>('Votre demande').value).toBe('Ma longue demande')
})

test('un outil incompatible est annoncé, et le lancement se fait sans lui', async () => {
  assistant.connector = chatgpt
  assistant.tools = [given(reserved, { compatible: false, reason: 'reserved' })]
  await openAssistant()
  expect(screen.getByText('Disponible uniquement avec Claude. L’assistant travaillera sans Réservé.')).toBeDefined()
  type('Votre demande', 'Bonjour')
  click('Lancer l’assistant')
  await waitFor(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toEqual([['request', 'Bonjour']])
})

test('un compte retiré entre-temps empêche le lancement, avec la raison', async () => {
  assistant.tools = [given(notion)]
  replies['POST /api/assistants/a1/runs'] = () => {
    assistant = { ...assistant, tools: [given(notion, { account: 'to_relink' })] }
    return refusal(409, 'to_relink', { tool: 'notion' })
  }
  await openAssistant()
  type('Votre demande', 'Bonjour')
  click('Lancer l’assistant')
  expect(await screen.findByText(/Votre compte Notion est à relier de nouveau. Rien n’a été lancé/)).toBeDefined()
  expect(await screen.findByRole('link', { name: /^Relier de nouveau/ })).toBeDefined()
  expect(screen.getByLabelText<HTMLTextAreaElement>('Votre demande').value).toBe('Bonjour')
})

test('le résultat liste les actions, leur heure et leur issue', async () => {
  runs = [
    {
      ...run,
      status: 'done',
      answer: 'Fini',
      actions: [
        read,
        { ...read, id: 'x3', status: 'failed' },
        { ...draft, status: 'refused' },
        { ...draft, id: 'x4', status: 'uncertain' },
        { ...draft, id: 'x5', status: 'expired', content: null },
      ],
    },
  ]
  await openAssistant()
  const list = within(await screen.findByRole('list', { name: 'Actions dans vos applications' }))
  for (const text of ['Consulté', 'Échec', 'Refusé', 'À vérifier', 'Sans réponse, pas fait']) expect(list.getByText(text)).toBeDefined()
  expect(list.getByText(/vérifiez là-bas/)).toBeDefined()
  // Ce qui était proposé reste lisible par la personne, quand le backend le lui rend.
  expect(list.getAllByText('Voir ce qui était proposé')).toHaveLength(2)
})

test('la limite d’actions est expliquée', async () => {
  runs = [{ ...run, status: 'failed', failure: 'too_many_actions' }]
  await openAssistant()
  expect(await screen.findByText(/limite de 50 actions/)).toBeDefined()
})

// Accord

test.each([
  ['Accepter', true, 'Accepté et fait'],
  ['Refuser', false, 'Refusé'],
])('la demande d’accord montre tout le contenu : %s', async (button, accept, shown) => {
  runs = [{ ...run, actions: [read, draft] }]
  replies['POST /api/runs/r1/actions/x2'] = () => {
    runs = [{ ...run, status: 'done', answer: 'Fini', actions: [read, { ...draft, status: accept ? 'done' : 'refused' }] }]
    return { body: { status: 'ok' } }
  }
  await openAssistant()
  const request = within(await screen.findByRole('region', { name: 'Votre accord est demandé' }))
  expect(request.getByText('Créer un brouillon')).toBeDefined()
  expect(request.getByText(/lea@example.com/)).toBeDefined()
  // Du simple texte, où un caractère invisible se voit.
  expect(request.getByText(/<b>à demain<\/b>�/)).toBeDefined()
  expect(request.getByText(/Sans réponse avant/)).toBeDefined()
  expect(screen.getByText('L’assistant attend votre accord pour continuer.')).toBeDefined()
  click(button)
  expect(await screen.findByText(shown)).toBeDefined()
  expect(calls).toEqual([{ method: 'POST', url: '/api/runs/r1/actions/x2', body: { accept } }])
  expect(screen.queryByRole('region', { name: 'Votre accord est demandé' })).toBeNull()
  expect(document.activeElement?.id).toBe('resultats')
})

test('une demande qui n’attend plus le dit', async () => {
  runs = [{ ...run, actions: [draft] }]
  replies['POST /api/runs/r1/actions/x2'] = refusal(409, 'already_answered')
  await openAssistant()
  fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }))
  expect(await screen.findByText('Cette demande n’attend plus de réponse.')).toBeDefined()
})

test('un collègue voit que le travail attend, sans pouvoir répondre', async () => {
  runs = [{ ...run, mine: false, author: 'Sami', actions: [{ ...draft, content: null }] }]
  await openAssistant()
  expect(await screen.findByText('Attend un accord')).toBeDefined()
  expect(screen.getByText(/Seule la personne qui a lancé/)).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Accepter' })).toBeNull()
})

test('« Aujourd’hui » signale un accord demandé', async () => {
  const item = { assistantId: 'a1', assistantName: 'Accueil', request: 'x', status: 'running', createdAt: run.createdAt }
  recent = [{ ...item, id: 'r1', waiting: true }, { ...item, id: 'r2', waiting: false }]
  open('/espaces/w1')
  expect(await screen.findByText('Accord demandé')).toBeDefined()
  expect(screen.getByText('En cours')).toBeDefined()
})

// Export

test('le téléchargement cite les outils et dit ce qui ne suit pas', async () => {
  assistant.tools = [given(notion), given(gmail)]
  await openAssistant()
  const text = screen.getByText(/Le fichier cite ses outils/).textContent
  expect(text).toMatch(/Notion et Gmail.*aucun accès.*si elle et votre abonnement le permettent.*ne s’y applique pas/)
})
