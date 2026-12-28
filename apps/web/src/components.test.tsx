import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'
import type { AiComponent } from './components/ComponentsPanel.tsx'

type Answer = { code?: number; body: object }
let calls: { method: string; url: string; body: unknown }[]
let replies: Record<string, Answer>
let connectors: object[]
let components: AiComponent[]

const unused = { slug: null, hosts: null, installedAt: null, connectors: 0, assistants: 0 }
const claude: AiComponent = { ...unused, provider: 'anthropic', app: 'Claude', company: 'Anthropic', keyUrl: 'https://anthropic.test' }
const example: AiComponent = {
  provider: 'installe:exemple',
  slug: 'exemple',
  app: 'Exemple',
  company: 'Exemple SA',
  keyUrl: 'https://exemple.test/cles',
  hosts: ['api.exemple.test'],
  installedAt: '2026-12-28T10:00:00Z',
  connectors: 1,
  assistants: 2,
}
const preview = {
  slug: 'exemple',
  app: 'Exemple',
  company: 'Exemple SA',
  keyUrl: 'https://exemple.test/cles',
  hosts: ['api.exemple.test'],
  notice: 'Que du texte.',
  fingerprint: 'abc',
  replaces: false,
  addedHosts: [] as string[],
}
const connector = {
  id: 'c1',
  name: 'Atelier',
  provider: 'installe:exemple',
  app: 'Exemple',
  installed: true,
  model: 'exemple-1',
  modelLabel: 'Modèle 1',
  keyHint: '1234',
  status: 'connected',
  checkedAt: '2026-12-28T10:00:00Z',
  assistants: 2,
}

beforeEach(async () => {
  calls = []
  replies = {}
  connectors = []
  components = [claude]
  vi.stubGlobal('scrollTo', () => {})
  const organization = { id: 'org-1', name: 'Fleurs' }
  const roles = [{ name: 'ADMIN', label: 'Administrateur', claims: [] }]
  const reads: Record<string, () => object> = {
    '/api/account/me': () => ({ user: { name: 'Camille', email: 'camille@example.com', organization, roles, claims: [] } }),
    '/api/connectors': () => ({ organization, connectors }),
    '/api/components': () => ({ organization, components }),
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && reads[url]) return Response.json({ status: 'ok', ...reads[url]() })
    calls.push({ method, url, body: init.body && JSON.parse(String(init.body)) })
    const { code = 200, body } = replies[`${method} ${url}`] ?? { body: { status: 'ok' } }
    return Response.json(body, { status: code })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
async function open() {
  render(
    <MemoryRouter initialEntries={['/connecteurs']}>
      <App />
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'IA disponibles' })
}
function choose(content = 'export default {}') {
  fireEvent.change(screen.getByLabelText('Fichier du composant'), {
    target: { files: [new File([content], 'exemple.js')] },
  })
  click('Continuer')
}
const previewed = (changes: object = {}) => {
  replies['POST /api/components/preview'] = { body: { status: 'ok', component: { ...preview, ...changes } } }
}

test('montre les adresses et ce qu’elles recevront, puis installe seulement après accord', async () => {
  previewed()
  await open()
  click('Installer un composant')
  click('Continuer')
  expect(await screen.findByText('Choisissez le fichier du composant.')).toBeDefined()
  choose()
  expect(await screen.findByRole('heading', { name: 'Installer Exemple ?' })).toBeDefined()
  expect(screen.getByText('Exemple SA')).toBeDefined()
  expect(screen.getByText('api.exemple.test')).toBeDefined()
  expect(screen.getByText(/recevra la clé d’API, les assistants, leurs demandes et les fichiers joints/)).toBeDefined()
  expect(calls.map(({ method }) => method)).toEqual(['POST'])

  // Annuler n'installe rien.
  click('Annuler')
  expect(calls).toHaveLength(1)
  click('Installer un composant')
  choose()
  await screen.findByRole('heading', { name: 'Installer Exemple ?' })
  components = [claude, { ...example, connectors: 0, assistants: 0 }]
  click('Accepter et installer')
  expect(await screen.findByText(/Exemple est installé/)).toBeDefined()
  expect(calls.at(-1)).toEqual({
    method: 'PUT',
    url: '/api/components/exemple',
    body: { source: 'export default {}', fingerprint: 'abc' },
  })
  expect(screen.getByText(/Peut joindre api.exemple.test. Aucun connecteur ne l’utilise/)).toBeDefined()

  // L'IA est proposée aussitôt, avec sa provenance.
  click('Ajouter un connecteur')
  fireEvent.click(screen.getByRole('radio', { name: 'Exemple Installé par votre organisation' }))
  expect(screen.getByText(/seront envoyées à api.exemple.test/)).toBeDefined()
})

test.each([
  [422, { status: 'invalid_component', problem: 'not_loadable' }, /n’est pas un composant/],
  [422, { status: 'invalid_component', problem: 'missing_field', field: 'company' }, /il manque la société/],
  [422, { status: 'invalid_component', problem: 'invalid_field', field: 'hosts' }, /les adresses à joindre \(hosts\) n’a/],
  [413, { status: 'too_large' }, /dépasse 1 Mo/],
])('explique un fichier refusé (%i, %o)', async (code, body, text) => {
  replies['POST /api/components/preview'] = { code, body }
  await open()
  click('Installer un composant')
  choose()
  expect(await screen.findByText(text)).toBeDefined()
  expect(screen.getByLabelText('Fichier du composant').getAttribute('aria-invalid')).toBe('true')
})

test('un remplacement signale l’adresse ajoutée, et la limite est expliquée', async () => {
  components = [claude, example]
  previewed({ replaces: true, hosts: ['api.exemple.test', 'autre.test'], addedHosts: ['autre.test'] })
  replies['PUT /api/components/exemple'] = { code: 422, body: { status: 'too_many_components' } }
  await open()
  click('Remplacer')
  choose()
  expect(await screen.findByRole('heading', { name: 'Remplacer Exemple ?' })).toBeDefined()
  expect(within(screen.getByText('autre.test')).getByText('Nouvelle')).toBeDefined()
  expect(screen.getByText(/les clés déjà saisies pour cette IA ne serviront plus/)).toBeDefined()
  click('Accepter et remplacer')
  expect(await screen.findByText(/limite de 10 composants/)).toBeDefined()
})

test('retirer un composant annonce ce qui l’utilise', async () => {
  components = [claude, example]
  await open()
  click('Retirer')
  expect(screen.getByText(/Utilisé par un connecteur et 2 assistants. Ils ne pourront plus servir/)).toBeDefined()
  components = [claude]
  click('Retirer le composant')
  expect(await screen.findByText('Le composant Exemple est retiré.')).toBeDefined()
  expect(calls).toEqual([{ method: 'DELETE', url: '/api/components/exemple', body: undefined }])
})

test('un connecteur sans composant ne peut qu’être supprimé', async () => {
  connectors = [{ ...connector, installed: false, status: 'unsupported' }]
  await open()
  expect(screen.getByText('Plus pris en charge')).toBeDefined()
  const actions = within(screen.getByRole('group', { name: 'Actions sur Atelier' }))
  expect(actions.getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Supprimer'])
})

test('une adresse ajoutée demande de ressaisir la clé', async () => {
  connectors = [{ ...connector, status: 'key_to_renew' }]
  components = [claude, { ...example, hosts: ['api.exemple.test', 'autre.test'] }]
  await open()
  expect(screen.getByText('Clé à ressaisir')).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Tester' })).toBeNull()
  click('Ressaisir la clé')
  expect(screen.getByText(/seront envoyées à api.exemple.test, autre.test/)).toBeDefined()
  replies['POST /api/connectors/models'] = { body: { status: 'ok', models: [{ id: 'exemple-1', label: 'Modèle 1' }] } }
  fireEvent.change(screen.getByLabelText('Clé d’API'), { target: { value: 'sk-essai' } })
  click('Continuer')
  await screen.findByLabelText('Modèle')
  click('Enregistrer')
  await waitFor(() => expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { key: 'sk-essai', model: 'exemple-1' } }))
})
