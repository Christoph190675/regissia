import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'
import { type Assistant, type AssistantConnector, type ConnectorChoice } from './assistants.ts'
import type { ListedCompetence } from './competences.ts'
import type { AiComponent } from './components/ComponentsPanel.tsx'
import type { Run } from './components/RunPanel.tsx'

type Answer = { code?: number; body: object }
let calls: { method: string; url: string; body: unknown }[]
/** Réponse à une demande qui change quelque chose, par « MÉTHODE adresse ». */
let replies: Record<string, Answer | (() => Answer)>
let claims: string[]
let roles: { name: string; label: string; claims: string[] }[]
let connectors: (ConnectorChoice & object)[]
let assistant: Assistant
let competences: ListedCompetence[]
let cards: object[]
let runs: Run[]
let recent: object[]
let space: { id: string; parentId: null; name: string; assistants: number }

const all = ['READ', 'CREATE', 'WRITE', 'DELETE', 'EXPORT'].map((claim) => `ASSISTANT:${claim}`)
const chiffrage = { id: 's1', name: 'Chiffrage', description: 'Pour un prix', complete: true, assistants: 1 }
const claude: AssistantConnector = {
  id: 'c1',
  name: 'Boutique',
  provider: 'anthropic',
  app: 'Claude',
  company: 'Anthropic',
  icon: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
  installed: false,
  notice: null,
  modelLabel: 'Claude Essai',
  status: 'connected',
  usesTools: true,
}
const unused = { slug: null, hosts: null, installedAt: null, connectors: 0, assistants: 0 }
const components: AiComponent[] = [
  { ...unused, provider: 'openai', app: 'ChatGPT', company: 'OpenAI', keyUrl: 'https://openai.test' },
  { ...unused, provider: 'anthropic', app: 'Claude', company: 'Anthropic', keyUrl: 'https://anthropic.test' },
]
const managed = { ...claude, model: 'claude-essai', keyHint: '1234', checkedAt: '2026-12-26T10:00:00Z', assistants: 2 }
const run: Run = {
  id: 'r1',
  author: 'Camille',
  mine: true,
  connectorName: 'Boutique',
  app: 'Claude',
  company: 'Anthropic',
  icon: null,
  modelLabel: 'Claude Essai',
  request: 'Un devis pour Léa',
  status: 'done',
  failure: null,
  answer: 'Voici le devis.',
  filesSkipped: 0,
  createdAt: '2026-12-26T10:00:00Z',
  finishedAt: '2026-12-26T10:01:00Z',
  files: [
    { id: 'f1', kind: 'input', name: 'prix.txt', size: 12 },
    { id: 'f2', kind: 'output', name: 'devis.pdf', size: 2_048 },
  ],
  actions: [],
}

beforeEach(() => {
  calls = []
  replies = {}
  claims = ['WORKSPACE:READ', ...all]
  roles = []
  connectors = [claude]
  assistant = {
    id: 'a1',
    name: 'Devis',
    description: 'Prépare les devis',
    workspace: { id: 'w1', name: 'Clients' },
    context: { text: 'Une fleuriste', complete: true },
    competences: [chiffrage],
    tools: [],
    connector: claude,
    upload: { state: 'up_to_date', uploadedAt: '2026-12-26T09:00:00Z' },
  }
  competences = [chiffrage, { ...chiffrage, id: 's2', name: 'Rélance', assistants: 0 }]
  cards = []
  runs = []
  recent = []
  space = { id: 'w1', parentId: null, name: 'Clients', assistants: 0 }
  sessionStorage.clear()
  vi.stubGlobal('scrollTo', () => {})
  URL.createObjectURL = () => 'blob:essai'
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = vi.fn()
  const organization = { id: 'org-1', name: 'Fleurs' }
  const reads: [RegExp, () => object][] = [
    [/^\/api\/account\/me$/, () => ({ user: { name: 'Camille', email: 'camille@example.com', organization, roles, claims } })],
    [/^\/api\/workspaces$/, () => ({ organization, workspaces: [{ ...space, description: '', icon: 'folder', color: 'plum' }] })],
    [/context$/, () => ({ context: { answers: {}, inherited: { identity: [], audience: [], priority: [] }, instructions: 'Une fleuriste', correctedFrom: null, outdated: false, complete: true } })],
    [/workspaces\/w1\/assistants$/, () => ({ assistants: cards })],
    [/workspaces\/w1\/runs\?since=/, () => ({ runs: recent })],
    [/assistants\/a1$/, () => ({ organization, assistant })],
    [/assistants\/a1\/runs$/, () => ({ runs })],
    [/competences$/, () => ({ organization, competences })],
    [/competences\/s2$/, () => ({ organization, competence: { text: 'Les consignes complètes' } })],
    [/connectors\/choices$/, () => ({ connectors })],
    [/connectors$/, () => ({ organization, connectors })],
    [/api\/tools$/, () => ({ organization, tools: [] })],
    [/tool-accounts$/, () => ({ accounts: [] })],
    [/components$/, () => ({ organization, components })],
    [/\/(skill|files\/f\d)$/, () => ({})],
  ]
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const read = method === 'GET' && !replies[`GET ${url}`] && reads.find(([pattern]) => pattern.test(url))
    if (read) return Response.json({ status: 'ok', ...read[1]() })
    const body = init.body instanceof FormData ? [...init.body] : init.body && JSON.parse(String(init.body))
    calls.push({ method, url, body })
    const reply = replies[`${method} ${url}`]
    const { code = 200, body: answer } = (typeof reply === 'function' ? reply() : reply) ?? { body: { status: 'ok' } }
    return Response.json(answer, { status: code })
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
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
  await screen.findByRole('heading', { level: 1, name: 'Devis' })
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const refusal = (code: number, status: string): Answer => ({ code, body: { status } })
const buttonNamed = (name: string) => screen.queryByRole('button', { name })

test('créer un assistant : identité, puis compétences cherchées, lues et cochées', async () => {
  replies['POST /api/workspaces/w1/assistants'] = { body: { status: 'ok', id: 'a1' } }
  open('/espaces/w1')
  fireEvent.click(await screen.findByRole('button', { name: 'Créer un assistant' }))
  await screen.findByRole('option', { name: 'Boutique (Claude, Claude Essai)' })
  expect(screen.getByText('Contexte reçu de « Clients »')).toBeDefined()
  click('Continuer')
  expect(await screen.findByText('Donnez un nom à l’assistant.')).toBeDefined()
  type('Nom de l’assistant', ' Devis ')
  type('Description', 'x'.repeat(201))
  click('Continuer')
  expect(await screen.findByText('201 caractères, pour 200 au maximum.')).toBeDefined()
  type('Description', 'Prépare les devis')
  type('Connecteur (facultatif)', 'c1')
  click('Continuer')

  fireEvent.click(await screen.findByRole('checkbox', { name: /^Chiffrage/ }))
  type('Chercher une compétence par son nom', 'RELANCE')
  expect(screen.queryByRole('checkbox', { name: /^Chiffrage/ })).toBeNull()
  const details = screen.getByText('Lire').closest('details')!
  details.open = true
  fireEvent(details, new Event('toggle'))
  expect(await screen.findByText('Les consignes complètes')).toBeDefined()
  fireEvent.click(screen.getByRole('checkbox', { name: /^Rélance/ }))
  expect(screen.getByText('2 compétences choisies.')).toBeDefined()
  click('Continuer')
  await screen.findByText(/n’a pas encore activé d’outil/)
  click('Créer l’assistant')
  expect(await screen.findByText('L’assistant « Devis » est créé.')).toBeDefined()
  expect(calls).toEqual([
    {
      method: 'POST',
      url: '/api/workspaces/w1/assistants',
      body: { name: 'Devis', description: 'Prépare les devis', connectorId: 'c1', competenceIds: ['s1', 's2'], tools: [] },
    },
  ])
})

test('une compétence créée sur place est cochée, et la saisie de l’assistant conservée', async () => {
  competences = []
  replies['POST /api/competences/preview'] = { body: { status: 'ok', text: 'Relecture' } }
  replies['POST /api/competences'] = () => {
    competences = [{ ...chiffrage, id: 's9', name: 'Accueil' }]
    return { body: { status: 'ok', id: 's9' } }
  }
  replies['POST /api/workspaces/w1/assistants'] = { body: { status: 'ok', id: 'a1' } }
  open('/espaces/w1')
  fireEvent.click(await screen.findByRole('button', { name: 'Créer un assistant' }))
  type('Nom de l’assistant', 'Devis')
  type('Description', 'Prépare les devis')
  click('Continuer')
  expect(await screen.findByText(/n’a pas encore de compétence/)).toBeDefined()
  click('Créer une compétence')
  type('Nom de la compétence', 'Accueil')
  for (const field of screen.getAllByRole('textbox').slice(1)) fireEvent.change(field, { target: { value: 'Texte' } })
  click('Continuer')
  await screen.findByText('Relecture')
  click('Créer la compétence')
  expect((await screen.findByRole<HTMLInputElement>('checkbox', { name: /^Accueil/ })).checked).toBe(true)
  click('Continuer')
  await screen.findByText(/n’a pas encore activé d’outil/)
  click('Créer l’assistant')
  await screen.findByText('L’assistant « Devis » est créé.')
  expect(calls.at(-1)!.body).toEqual({ name: 'Devis', description: 'Prépare les devis', connectorId: null, competenceIds: ['s9'], tools: [] })
})

test('ajouter ou retirer des compétences depuis la page de l’assistant', async () => {
  await openAssistant()
  expect(screen.getByRole('link', { name: 'Chiffrage' }).getAttribute('href')).toBe('/competences/s1')
  click('Ajouter ou retirer des compétences')
  fireEvent.click(await screen.findByRole('checkbox', { name: /^Chiffrage/ }))
  expect(screen.getByText(/Il en faut une pour utiliser l’assistant/)).toBeDefined()
  fireEvent.click(screen.getByRole('checkbox', { name: /^Rélance/ }))
  click('Enregistrer')
  expect(await screen.findByText('L’assistant est modifié.')).toBeDefined()
  expect(calls).toEqual([{ method: 'PATCH', url: '/api/assistants/a1', body: { competenceIds: ['s2'] } }])
})

test('au-delà de 20 compétences, les autres ne peuvent plus être cochées', async () => {
  competences = Array.from({ length: 21 }, (_, index) => ({ ...chiffrage, id: `n${index}`, name: `Savoir ${index}` }))
  assistant = { ...assistant, competences: competences.slice(0, 20) }
  await openAssistant()
  click('Ajouter ou retirer des compétences')
  const last = await screen.findByRole<HTMLInputElement>('checkbox', { name: /^Savoir 20/ })
  expect(last.disabled).toBe(true)
  expect(screen.getByText(/Vous avez atteint le maximum/)).toBeDefined()
  fireEvent.click(screen.getByRole('checkbox', { name: /^Savoir 0/ }))
  expect(last.disabled).toBe(false)
})

test('une compétence supprimée entre-temps quitte le choix, avec une explication', async () => {
  await openAssistant()
  click('Ajouter ou retirer des compétences')
  fireEvent.click(await screen.findByRole('checkbox', { name: /^Rélance/ }))
  replies['PATCH /api/assistants/a1'] = () => {
    competences = [chiffrage]
    return refusal(422, 'unknown_competence')
  }
  click('Enregistrer')
  expect(await screen.findByText(/vient d’être supprimée/)).toBeDefined()
  expect(screen.queryByRole('checkbox', { name: /^Rélance/ })).toBeNull()
  expect(screen.getByText('1 compétence choisie.')).toBeDefined()
})

test('sans compétence, l’assistant ne peut être ni téléchargé, ni envoyé, ni lancé', async () => {
  assistant = { ...assistant, competences: [], upload: { state: 'outdated', uploadedAt: '2026-12-26T09:00:00Z' } }
  await openAssistant()
  expect(screen.getByText(/Donnez-lui-en une pour l’envoyer à son IA ou le télécharger/)).toBeDefined()
  expect(screen.getByText(/donnez-lui d’abord une compétence/)).toBeDefined()
  for (const name of ['Télécharger l’assistant', 'Renvoyer à l’IA', 'Lancer l’assistant']) expect(buttonNamed(name)).toBeNull()
})

test('annuler ne crée rien, et sans connecteur la création reste possible', async () => {
  connectors = []
  open('/espaces/w1')
  fireEvent.click(await screen.findByRole('button', { name: 'Créer un assistant' }))
  expect(await screen.findByText(/Un administrateur peut en ajouter un/)).toBeDefined()
  type('Nom de l’assistant', 'Devis')
  click('Annuler')
  expect(screen.queryByLabelText('Nom de l’assistant')).toBeNull()
  expect(calls).toEqual([])
})

test('un nom déjà pris ramène à la première étape', async () => {
  replies['PATCH /api/assistants/a1'] = refusal(409, 'name_taken')
  await openAssistant()
  click('Modifier l’assistant')
  type('Nom de l’assistant', 'Relances')
  click('Continuer')
  await screen.findByRole('checkbox', { name: /^Chiffrage/ })
  click('Continuer')
  await screen.findByText(/n’a pas encore activé d’outil/)
  click('Enregistrer')
  expect(await screen.findByText('Un assistant de cet espace porte déjà ce nom.')).toBeDefined()
  expect(calls.at(-1)!.body).toEqual({ name: 'Relances' })
})

test('l’espace montre ses assistants et les travaux du jour, relus tant qu’un travail est en cours', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  space.assistants = 1
  cards = [{ id: 'a1', name: 'Devis', description: 'Prépare les devis', connectorName: 'Boutique', app: 'Claude', icon: claude.icon, upload: { state: 'outdated', uploadedAt: null } }]
  const working = { id: 'r1', assistantId: 'a1', assistantName: 'Devis', request: 'Pour Léa', status: 'running', createdAt: run.createdAt }
  recent = [working]
  open('/espaces/w1')
  const card = await screen.findByRole('link', { name: /Devis ?Prépare les devis/ })
  expect(card.getAttribute('href')).toBe('/espaces/w1/assistants/a1')
  expect(card.querySelector('.ai-icon')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/)
  expect(within(card).getByText('À renvoyer')).toBeDefined()
  expect(screen.getByText('1 assistant en scène')).toBeDefined()
  expect(screen.getByText('En cours')).toBeDefined()
  recent = [{ ...working, status: 'done' }]
  await vi.advanceTimersByTimeAsync(3_100)
  expect(await screen.findByText('Terminé')).toBeDefined()
})

test('supprimer un espace annonce ses assistants', async () => {
  space.assistants = 2
  claims.push('WORKSPACE:DELETE')
  open('/espaces/w1')
  fireEvent.click(await screen.findByRole('button', { name: 'Actions sur Clients' }))
  click('Supprimer')
  expect(await screen.findByText(/2 assistants avec leurs résultats/)).toBeDefined()
  click('Supprimer définitivement')
  await waitFor(() => expect(calls.at(-1)?.url).toBe('/api/workspaces/w1?withChildren=true'))
})

test('sans droit, les actions d’un assistant sont cachées', async () => {
  claims = ['WORKSPACE:READ', 'ASSISTANT:READ']
  runs = [{ ...run, mine: false }]
  await openAssistant()
  await screen.findByText('Voici le devis.')
  for (const name of ['Modifier l’assistant', 'Ajouter ou retirer des compétences', 'Supprimer l’assistant', 'Renvoyer à l’IA', 'Télécharger l’assistant', 'Lancer l’assistant', 'Effacer ce résultat']) {
    expect(screen.queryByRole('button', { name })).toBeNull()
  }
  cleanup()
  claims = ['WORKSPACE:READ']
  open('/espaces/w1/assistants/a1')
  expect(await screen.findByRole('link', { name: 'Revenir à l’accueil' })).toBeDefined()
})

test('supprimer un assistant rappelle que ses copies restent dans l’IA', async () => {
  await openAssistant()
  click('Supprimer l’assistant')
  expect(screen.getByText(/copies déjà envoyées ou importées dans une IA y resteront/)).toBeDefined()
  click('Supprimer définitivement')
  expect(await screen.findByRole('heading', { level: 2, name: 'Clients' })).toBeDefined()
  expect(calls).toEqual([{ method: 'DELETE', url: '/api/assistants/a1', body: undefined }])
})

test('un assistant disparu le dit', async () => {
  replies['GET /api/assistants/a1'] = refusal(404, 'not_found')
  open('/espaces/w1/assistants/a1')
  expect(await screen.findByRole('heading', { name: 'Assistant introuvable' })).toBeDefined()
})

test('envoyer un assistant dit ce qui part, vers qui, et où il n’apparaîtra pas', async () => {
  assistant = { ...assistant, upload: { state: 'never', uploadedAt: null } }
  await openAssistant()
  expect(screen.getByText(/Regissia transmet à Anthropic le nom/)).toBeDefined()
  expect(screen.queryByLabelText('Votre demande')).toBeNull()
  assistant = { ...assistant, upload: { state: 'up_to_date', uploadedAt: '2026-12-26T09:00:00Z' } }
  click('Envoyer à l’IA')
  expect(await screen.findByText(/n’apparaît pas dans l’application Claude/)).toBeDefined()
  expect(await screen.findByLabelText('Votre demande')).toBeDefined()

  replies['POST /api/assistants/a1/upload'] = refusal(422, 'invalid_key')
  click('Renvoyer à l’IA')
  expect(await screen.findByText(/refuse la clé de ce connecteur/)).toBeDefined()
})

test('une IA qui ne conserve pas l’assistant le reçoit à chaque lancement', async () => {
  const notice = 'Gemini ne lit que les textes et les images.'
  const connector = { ...claude, provider: 'gemini', app: 'Gemini', company: 'Google', notice }
  assistant = { ...assistant, connector, upload: { state: 'not_needed', uploadedAt: null } }
  await openAssistant()
  expect(screen.getByText(/transmis à chaque lancement/)).toBeDefined()
  expect(screen.queryByRole('button', { name: /à l’IA$/ })).toBeNull()
  expect(screen.getByText(notice)).toBeDefined()
  expect(screen.getByText(/Regissia transmet à Google, à chaque lancement/)).toBeDefined()
  expect(screen.getByRole('button', { name: 'Lancer l’assistant' })).toBeDefined()
})

test.each([
  ['unsupported', /Claude n’est plus pris en charge/, /choisissez un autre connecteur dans/, ' : plus pris en charge'],
  ['key_to_renew', /à ressaisir par un administrateur/, /quand la clé de son connecteur/, ' : clé à ressaisir'],
] as const)('un connecteur « %s » ne permet ni envoi ni lancement', async (state, warning, obstacle, label) => {
  const connector = { ...claude, status: state }
  assistant = { ...assistant, connector }
  connectors = [connector]
  runs = [run]
  await openAssistant()
  expect(screen.getByText(warning)).toBeDefined()
  expect(screen.getByText(obstacle)).toBeDefined()
  for (const name of ['Renvoyer à l’IA', 'Lancer l’assistant']) expect(screen.queryByRole('button', { name })).toBeNull()
  // Les résultats déjà reçus gardent le nom de leur IA.
  expect(await screen.findByText('Lancé par Camille, avec Boutique (Claude, Claude Essai).')).toBeDefined()
  click('Choisir un autre connecteur')
  expect(await screen.findByRole('option', { name: `Boutique (Claude, Claude Essai)${label}` })).toBeDefined()
})

test('l’icône d’une IA n’est jamais insérée dans la page, et son initiale la remplace', async () => {
  runs = [run]
  await openAssistant()
  const [ofConnector] = document.querySelectorAll('img.ai-icon')
  expect(ofConnector!.getAttribute('src')).toBe(`data:image/svg+xml,${encodeURIComponent(claude.icon!)}`)
  expect(document.querySelector('main script, main svg')).toBeNull()
  await screen.findByText(/Lancé par Camille/)
  expect(document.querySelector('.runs .ai-initial')?.textContent).toBe('C')
})

test('sans connecteur, propose d’en choisir un, ou d’en ajouter un à un ADMIN', async () => {
  assistant = { ...assistant, connector: null, upload: { state: 'never', uploadedAt: null } }
  await openAssistant()
  fireEvent.click(await screen.findByRole('button', { name: 'Choisir un connecteur' }))
  expect(await screen.findByLabelText('Connecteur (facultatif)')).toBeDefined()
  cleanup()

  connectors = []
  roles = [{ name: 'ADMIN', label: 'Administrateur', claims: [] }]
  await openAssistant()
  // L'un dans le menu, l'autre dans « Son IA » une fois les connecteurs lus.
  await waitFor(() => expect(screen.getAllByRole('link', { name: 'Connecteurs' })).toHaveLength(2))
  for (const link of screen.getAllByRole('link', { name: 'Connecteurs' })) {
    expect(link.getAttribute('href')).toBe('/connecteurs')
  }
})

test('télécharger un assistant explique comment l’ajouter à chaque IA', async () => {
  await openAssistant()
  click('Télécharger l’assistant')
  expect(await screen.findByText(/Le fichier est téléchargé/)).toBeDefined()
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce()
  for (const app of ['Claude', 'ChatGPT', 'Gemini']) expect(screen.getByText(`Ajouter à ${app}`)).toBeDefined()
})

test('lancer un assistant avec un fichier, suivre le travail et lire le résultat', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'], shouldAdvanceTime: true })
  await openAssistant()
  expect(await screen.findByText('Aucun résultat pour l’instant.')).toBeDefined()
  const files = screen.getByLabelText('Fichiers à joindre (facultatif)')
  click('Lancer l’assistant')
  expect(await screen.findByText('Écrivez votre demande.')).toBeDefined()
  type('Votre demande', ' Un devis ')
  const many = Array.from({ length: 6 }, (_, index) => new File(['a'], `${index}.txt`))
  fireEvent.change(files, { target: { files: many } })
  click('Lancer l’assistant')
  await waitFor(() => expect(files.getAttribute('aria-invalid')).toBe('true'))
  expect(calls).toEqual([])
  fireEvent.change(files, { target: { files: many.slice(0, 1) } })
  runs = [{ ...run, status: 'running', answer: null, files: [] }]
  click('Lancer l’assistant')
  expect(await screen.findByText(/L’IA travaille/)).toBeDefined()
  expect(calls.at(-1)).toMatchObject({ url: '/api/assistants/a1/runs', body: [['request', 'Un devis'], ['files', { name: '0.txt' }]] })

  runs = [run]
  await vi.advanceTimersByTimeAsync(3_100)
  expect(await screen.findByText('Voici le devis.')).toBeDefined()
  expect(screen.getByText('Lancé par Camille, avec Boutique (Claude, Claude Essai).')).toBeDefined()
  expect(within(screen.getByRole('list', { name: 'Fichiers produits' })).getByText('2 Ko')).toBeDefined()
  click('Télécharger devis.pdf')
  await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce())
})

test.each([
  ['invalid_key', /La clé du connecteur est refusée/],
  ['no_credit', /Le crédit de votre organisation chez Anthropic est épuisé/],
  ['rate_limited', /limite les demandes/],
  ['model_unavailable', /Le modèle du connecteur n’est plus proposé/],
  ['skill_missing', /n’existe plus chez Anthropic/],
  ['refused', /Claude a refusé cette demande/],
  ['too_long', /trop long pour l’IA/],
  ['component_error', /Le composant Claude n’a pas pu terminer/],
  ['interrupted', /interrompu avant la fin/],
  ['provider_error', /n’a pas pu terminer/],
])('explique en français un échec « %s »', async (failure, text) => {
  runs = [{ ...run, status: 'failed', failure, answer: null, files: [] }]
  await openAssistant()
  expect(await screen.findByText(text)).toBeDefined()
})

test('effacer un résultat demande une confirmation', async () => {
  runs = [run]
  await openAssistant()
  await screen.findByText('Voici le devis.')
  click('Effacer ce résultat')
  runs = []
  click('Effacer définitivement')
  expect(await screen.findByText('Aucun résultat pour l’instant.')).toBeDefined()
  expect(calls).toEqual([{ method: 'DELETE', url: '/api/runs/r1', body: undefined }])
})

test('la page « Connecteurs » est réservée à un ADMIN', async () => {
  open('/connecteurs')
  expect(await screen.findByRole('link', { name: 'Revenir à l’accueil' })).toBeDefined()
  expect(screen.queryByRole('link', { name: 'Connecteurs' })).toBeNull()
})

test('ajouter un connecteur : clé refusée, puis acceptée, puis choix du modèle', async () => {
  roles = [{ name: 'ADMIN', label: 'Administrateur', claims: [] }]
  connectors = []
  open('/connecteurs')
  expect(await screen.findByText(/Aucun connecteur pour l’instant/)).toBeDefined()
  click('Ajouter un connecteur')
  click('Continuer')
  expect(await screen.findByText('Donnez un nom au connecteur.')).toBeDefined()
  fireEvent.click(screen.getByRole('radio', { name: 'Claude' }))
  expect(screen.getByText(/Anthropic facture son usage à votre organisation/)).toBeDefined()
  fireEvent.click(screen.getByRole('radio', { name: 'ChatGPT' }))
  expect(screen.getByText(/OpenAI facture son usage à votre organisation/)).toBeDefined()
  type('Nom du connecteur', 'Bureau')
  type('Clé d’API', 'sk-essai')
  replies['POST /api/connectors/models'] = refusal(422, 'invalid_key')
  click('Continuer')
  expect(await screen.findByText(/OpenAI refuse cette clé/)).toBeDefined()
  expect(screen.queryByLabelText('Modèle')).toBeNull()

  replies['POST /api/connectors/models'] = { body: { status: 'ok', models: [{ id: 'gpt-1', label: 'gpt-1' }, { id: 'gpt-2', label: 'gpt-2' }] } }
  click('Continuer')
  fireEvent.change(await screen.findByLabelText('Modèle'), { target: { value: 'gpt-2' } })
  connectors = [{ ...managed, name: 'Bureau' }]
  click('Enregistrer')
  expect(await screen.findByText('« Bureau » est connecté.')).toBeDefined()
  expect(calls.at(-1)!.body).toEqual({ name: 'Bureau', provider: 'openai', key: 'sk-essai', model: 'gpt-2' })
  expect(screen.getByText(/Clé se terminant par 1234/)).toBeDefined()
})

test('tester, modifier, remplacer la clé et supprimer un connecteur', async () => {
  roles = [{ name: 'ADMIN', label: 'Administrateur', claims: [] }]
  connectors = [managed]
  replies['POST /api/connectors/c1/check'] = () => {
    connectors = [{ ...managed, status: 'to_check' }]
    return refusal(422, 'unknown_model')
  }
  open('/connecteurs')
  expect(await screen.findByText('Connecté')).toBeDefined()
  click('Tester')
  expect(await screen.findByText(/ne propose plus ce modèle/)).toBeDefined()
  expect(screen.getByText('À vérifier')).toBeDefined()

  // Sans liste de modèles, l'écran propose de réessayer, et le nom reste modifiable.
  replies['POST /api/connectors/models'] = refusal(502, 'provider_unavailable')
  click('Modifier')
  expect(await screen.findByText(/La liste des modèles n’a pas pu être récupérée/)).toBeDefined()
  replies['POST /api/connectors/models'] = { body: { status: 'ok', models: [{ id: 'claude-essai', label: 'Claude Essai' }, { id: 'autre', label: 'Autre' }] } }
  click('Réessayer')
  fireEvent.change(await screen.findByLabelText('Modèle'), { target: { value: 'autre' } })
  type('Nom du connecteur', 'Atelier')
  click('Enregistrer')
  expect(await screen.findByText('« Atelier » est modifié.')).toBeDefined()
  expect(calls.at(-1)).toEqual({ method: 'PATCH', url: '/api/connectors/c1', body: { name: 'Atelier', model: 'autre' } })

  click('Remplacer la clé')
  type('Clé d’API', 'sk-nouvelle')
  click('Continuer')
  await screen.findByLabelText('Modèle')
  click('Enregistrer')
  expect(await screen.findByText('La clé de « Boutique » est remplacée.')).toBeDefined()
  expect(calls.at(-1)!.body).toEqual({ key: 'sk-nouvelle', model: 'claude-essai' })

  click('Supprimer')
  expect(screen.getByText(/2 assistants l’utilisent. Il faudra leur en choisir un autre/)).toBeDefined()
  connectors = []
  click('Supprimer définitivement')
  expect(await screen.findByText('« Boutique » est supprimé.')).toBeDefined()
})
