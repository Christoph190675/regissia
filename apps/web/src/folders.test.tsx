import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'
import type { FolderInput } from './components/SubfolderImport.tsx'
import { FakeDirectory, FakeFile } from './folders/fake-directory.ts'
import { freeName, safeName } from './folders/names.ts'
import type { Link } from './folders/storage.ts'
import type { Workspace } from './tree.ts'

// jsdom n'a pas de base IndexedDB : les vraies lectures sont rejouées dans Chrome (e2e/repertoires.e2e.ts).
const links = vi.hoisted(() => new Map<string, Link>())
vi.mock('./folders/storage.ts', () => ({
  readLink: async (userId: string, id: string) => links.get(`${userId} ${id}`),
  saveLink: async (link: Link) => void links.set(`${link.userId} ${link.workspaceId}`, link),
  forgetLinks: async (userId: string, ids: string[]) => ids.forEach((id) => links.delete(`${userId} ${id}`)),
  forgetDeleted: async (userId: string, organizationId: string, ids: string[]) => {
    for (const [key, link] of links) {
      if (link.userId === userId && link.organizationId === organizationId && !ids.includes(link.workspaceId)) links.delete(key)
    }
  },
}))

const organization = { id: 'org-1', name: 'Fleurs' }
const answers = { identity: 'Une fleuriste', audience: 'Des mariés', priority: 'Répondre vite' }
let userId: string
let claims: string[]
let workspaces: Workspace[]
let calls: { method: string; url: string; body: unknown }[]
let refusal: { url: string; code: number; status: string } | undefined
let folder: FakeDirectory
let runs: object[]
let organizations: { id: string; name: string }[] | undefined
let assistant: ReturnType<typeof newAssistant>
let picker: ReturnType<typeof vi.fn>

const done = {
  id: 'r1',
  author: 'Camille',
  mine: true,
  connectorName: 'Boutique',
  app: 'Claude',
  company: 'Anthropic',
  icon: null,
  modelLabel: 'Claude Essai',
  request: 'Un devis',
  status: 'done',
  failure: null,
  answer: 'Voici le devis.',
  filesSkipped: 0,
  createdAt: '2026-12-28T10:00:00Z',
  finishedAt: '2026-12-28T10:01:00Z',
  actions: [],
  files: [
    { id: 'f1', kind: 'input', name: 'prix.txt', size: 3 },
    { id: 'f2', kind: 'output', name: 'devis.pdf', size: 3 },
  ],
}
const newAssistant = () => ({
  id: 'a1',
  name: 'Devis : mariage',
  description: 'Prépare les devis',
  workspace: { id: 'w1', name: 'Clients' },
  context: { text: '', complete: true },
  competences: [{ id: 's1', name: 'Devis', description: 'Au besoin', complete: true }],
  tools: [],
  connector: { id: 'c1', name: 'Boutique', provider: 'anthropic', app: 'Claude', company: 'Anthropic', icon: null, installed: false, notice: null, modelLabel: 'Essai', usesTools: true, status: 'connected' },
  upload: { state: 'up_to_date', uploadedAt: '2026-12-26T09:00:00Z' },
})

const space = (id: string, name: string, parentId: string | null = null): Workspace => ({
  id,
  name,
  parentId,
  description: '',
  icon: 'folder',
  color: 'plum',
  assistants: 0,
})

/** Fait ce que ferait le backend : un espace par dossier, sauf ceux qui existent. */
function importInto(parentId: string, folders: FolderInput[]): object[] {
  return folders.map(({ name, children }) => {
    let found = workspaces.find((row) => row.parentId === parentId && row.name === name)
    if (!found) {
      found = space(`n-${name}`, name, parentId)
      workspaces = [...workspaces, found]
    }
    return { id: found.id, children: importInto(found.id, children) }
  })
}

beforeEach(() => {
  links.clear()
  userId = 'camille'
  claims = ['READ', 'CREATE', 'WRITE', 'DELETE'].flatMap((claim) => [`WORKSPACE:${claim}`, `ASSISTANT:${claim}`])
  claims.push('ASSISTANT:EXPORT')
  workspaces = [space('w1', 'Clients'), space('w9', 'Autre')]
  calls = []
  refusal = undefined
  runs = [done]
  organizations = undefined
  assistant = newAssistant()
  FakeFile.writeError = undefined
  folder = new FakeDirectory('Mes clients', {
    Dupont: { 'devis.txt': 'Roses 3 €', Archives: { '2025': {} } },
    Durand: {},
    Privé: {},
    'prix.txt': 'Tulipes 2 €',
    'notes.txt': 'Notes',
  })
  picker = vi.fn(async () => folder)
  sessionStorage.clear()
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('indexedDB', {})
  vi.stubGlobal('showDirectoryPicker', picker)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET') {
      if (refusal?.url === url) return Response.json({ status: refusal.status }, { status: refusal.code })
      if (url === '/api/account/me') {
        return Response.json({ user: { id: userId, name: 'Camille', email: 'c@example.com', organization, organizations, roles: [], claims } })
      }
      if (url === '/api/workspaces') return Response.json({ organization, workspaces })
      if (url.endsWith('/context')) {
        const inherited = { identity: [], audience: [], priority: [] }
        return Response.json({ context: { answers, inherited, instructions: 'Texte', correctedFrom: null, outdated: false, complete: true } })
      }
      if (url === '/api/assistants/a1') return Response.json({ organization, assistant })
      if (url.endsWith('/assistants')) return Response.json({ assistants: [] })
      if (url.includes('/runs')) return url.includes('/files/') ? new Response('PDF') : Response.json({ runs })
      return Response.json({ connectors: [] })
    }
    const body =
      init.body instanceof FormData
        ? await Promise.all([...init.body].map(async ([key, value]) => (typeof value === 'string' ? [key, value] : [key, value.name, await value.text()])))
        : init.body && JSON.parse(String(init.body))
    calls.push({ method, url, body })
    if (refusal?.url === url) return Response.json({ status: refusal.status }, { status: refusal.code })
    if (url.endsWith('/import')) return Response.json({ status: 'ok', folders: importInto(url.split('/')[3]!, body.folders) })
    if (url === '/api/workspaces/instructions') return Response.json({ status: 'ok', instructions: 'Texte' })
    if (url === '/api/workspaces') workspaces = [...workspaces, space(`n-${body.name}`, body.name, body.parentId)]
    if (method === 'PATCH') workspaces = workspaces.map((row) => (url.endsWith(`/${row.id}`) ? { ...row, ...body } : row))
    if (method === 'DELETE') workspaces = workspaces.filter(({ id }) => !url.includes(`/${id}?`))
    return Response.json({ status: 'ok', id: 'r2' })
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
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const click = async (name: string | RegExp) => fireEvent.click(await button(name))
const box = (name: string | RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name })
const link = (id: string, name: string, handle?: FakeDirectory, owner = userId) =>
  links.set(`${owner} ${id}`, {
    userId: owner,
    organizationId: 'org-1',
    workspaceId: id,
    name,
    ...(handle && { handle: handle as unknown as FileSystemDirectoryHandle }),
  })
const linked = () => Object.fromEntries([...links].map(([key, { name }]) => [key, name]))
const panel = async () => within((await screen.findByRole('heading', { name: 'Dossier' })).closest('section')!)
const choose = async (name: string, action: string) => {
  await click(`Actions sur ${name}`)
  fireEvent.click(within(screen.getByRole('group', { name: `Actions sur ${name}` })).getByRole('button', { name: action }))
}

test('associer un dossier, le retrouver, en changer, puis le dissocier', async () => {
  claims = ['WORKSPACE:READ']
  const first = folder
  const before = folder.tree()
  open('/espaces/w1')
  expect(await screen.findByText(/Aucun fichier n’est envoyé sans que vous l’ayez choisi/)).toBeDefined()
  await click('Associer un dossier')
  expect(await screen.findByText('Le dossier « Mes clients » est associé à cet espace.')).toBeDefined()
  expect(picker).toHaveBeenCalledWith({ mode: 'readwrite', id: 'regissia' })
  await waitFor(() => expect(document.activeElement?.textContent).toBe('Dossier'))
  // Sans le droit de créer, les sous-dossiers ne sont pas proposés.
  expect(screen.queryByText(/deviennent des sous-espaces/)).toBeNull()

  cleanup()
  open('/espaces/w1')
  expect(await (await panel()).findByText('Mes clients')).toBeDefined()
  folder = new FakeDirectory('Autre dossier')
  await click('Changer de dossier')
  expect(await screen.findByText('Autre dossier')).toBeDefined()
  await click('Dissocier')
  expect(await screen.findByText(/Il est toujours sur votre ordinateur/)).toBeDefined()
  expect(await button('Associer un dossier')).toBeDefined()
  expect(links.size).toBe(0)
  // Rien n'est parti vers le serveur, et rien n'a changé sur le disque.
  expect(calls).toEqual([])
  expect(first.tree()).toEqual(before)
})

test('l’icône d’information explique où restent les fichiers', async () => {
  open('/espaces/w1')
  const icon = await button('Où restent vos fichiers ?')
  const shown = () => screen.queryByRole('tooltip')?.textContent
  expect(shown()).toBeUndefined()
  fireEvent.pointerOver(icon, { pointerType: 'mouse' })
  expect(shown()).toMatch(/reste sur cet ordinateur.*Seuls les fichiers que vous choisissez.*pas partagés.*noms des sous-dossiers/)
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(shown()).toBeUndefined()
  // Au clavier, puis d'un appui sur un écran tactile.
  fireEvent.focus(icon)
  expect(shown()).toBeDefined()
  fireEvent.blur(icon)
  expect(shown()).toBeUndefined()
  fireEvent.click(icon)
  expect(shown()).toBeDefined()
  fireEvent.pointerDown(document.body)
  expect(shown()).toBeUndefined()
})

test('renoncer au choix ne change rien, et un dossier refusé est expliqué', async () => {
  open('/espaces/w1')
  picker.mockRejectedValueOnce(new DOMException('', 'AbortError'))
  await click('Associer un dossier')
  await waitFor(() => expect(document.activeElement?.textContent).toBe('Dossier'))
  expect(screen.queryByText(/refuse/)).toBeNull()
  picker.mockRejectedValueOnce(new DOMException('', 'SecurityError'))
  await click('Associer un dossier')
  expect(await screen.findByText('Le navigateur refuse ce dossier.')).toBeDefined()
  expect(links.size).toBe(0)
})

test('l’accord se redonne en un clic, sans chercher le dossier', async () => {
  link('w1', 'Mes clients', folder)
  folder.permission = 'prompt'
  folder.answer = 'denied'
  open('/espaces/w1')
  await click('Donner mon accord')
  expect(await screen.findByText('Le navigateur n’a pas reçu votre accord.')).toBeDefined()
  folder.answer = 'granted'
  await click('Donner mon accord')
  expect(await button('Voir les nouveaux sous-dossiers')).toBeDefined()
  expect(picker).not.toHaveBeenCalled()
})

test('un dossier introuvable est signalé et l’association est gardée', async () => {
  link('w1', 'Mes clients', folder)
  folder.gone = true
  open('/espaces/w1')
  expect(await screen.findByText(/est introuvable/)).toBeDefined()
  // Un disque rebranché suffit.
  folder.gone = false
  await click('Vérifier à nouveau')
  expect(await button('Voir les nouveaux sous-dossiers')).toBeDefined()
})

test('chaque compte a son dossier, même dans le même navigateur', async () => {
  link('w1', 'Mes clients', folder, 'lea')
  open('/espaces/w1')
  expect(await button('Associer un dossier')).toBeDefined()
  expect(screen.queryByText('Mes clients')).toBeNull()
})

test('un navigateur sans accès aux dossiers l’explique, sans bouton', async () => {
  Reflect.deleteProperty(window, 'showDirectoryPicker')
  open('/espaces/w1')
  expect(await screen.findByText(/Chrome et Edge le permettent/)).toBeDefined()
  expect((await panel()).queryByRole('button')).toBeNull()
})

test('les sous-dossiers cochés deviennent des sous-espaces, à la même place', async () => {
  workspaces.push(space('w2', 'Client Durand', 'w1'))
  link('w2', 'Durand')
  folder.entries.set('x'.repeat(101), new FakeDirectory('x'.repeat(101)))
  open('/espaces/w1')
  await screen.findByText(/n’a pas|Associez un dossier/)
  await click('Associer un dossier')
  expect(await screen.findByText(/Leurs noms seront visibles/)).toBeDefined()
  // Associer un dossier oublie les anciens liens : l'espace « Client Durand » est à relier.
  expect(box('Dupont').checked).toBe(false)
  expect(box(/^x+/).disabled).toBe(true)
  await click('Créer les sous-espaces')
  expect(await screen.findByText('Cochez au moins un sous-dossier.')).toBeDefined()

  await click('Sous-dossiers de Dupont')
  await click('Sous-dossiers de Archives')
  fireEvent.click(await screen.findByRole('checkbox', { name: '2025' }))
  expect([box('Dupont').checked, box('Archives').checked, box('Privé').checked]).toEqual([true, true, false])
  fireEvent.click(box('Archives'))
  expect([box('Dupont').checked, box('2025').checked]).toEqual([true, false])
  fireEvent.click(box('2025'))
  await click('Créer les sous-espaces')
  expect(await screen.findByText('3 sous-espaces sont créés.')).toBeDefined()
  expect(calls).toEqual([
    {
      method: 'POST',
      url: '/api/workspaces/w1/import',
      body: { folders: [{ name: 'Dupont', children: [{ name: 'Archives', children: [{ name: '2025', children: [] }] }] }] },
    },
  ])
  expect(linked()).toMatchObject({ 'camille n-Dupont': 'Dupont', 'camille n-Archives': 'Archives', 'camille n-2025': '2025' })
  fireEvent.click(await screen.findByRole('link', { name: '2025' }))
  expect(await screen.findByText('Mes clients / Dupont / Archives / 2025')).toBeDefined()
})

test('un sous-dossier ajouté plus tard se reprend, même dans un espace renommé', async () => {
  workspaces.push(space('w2', 'M. Dupont', 'w1'))
  link('w1', 'Mes clients', folder)
  link('w2', 'Dupont')
  open('/espaces/w1')
  await click('Voir les nouveaux sous-dossiers')
  expect(await screen.findByText('Déjà utilisé par l’espace « M. Dupont »')).toBeDefined()
  expect(box(/^Dupont/).disabled).toBe(true)
  await click('Sous-dossiers de Dupont')
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Archives' }))
  refusal = { url: '/api/workspaces/w1/import', code: 422, status: 'too_many_workspaces' }
  await click('Créer les sous-espaces')
  expect(await screen.findByText(/limite de 1 000 espaces/)).toBeDefined()
  refusal = undefined
  await click('Créer les sous-espaces')
  expect(await screen.findByText('1 sous-espace est créé.')).toBeDefined()
  expect(calls.at(-1)!.body).toEqual({ folders: [{ name: 'M. Dupont', children: [{ name: 'Archives', children: [] }] }] })
})

async function createChild(name: string) {
  await choose('Clients', 'Créer un espace enfant')
  fireEvent.change(await screen.findByLabelText('Nom de l’espace'), { target: { value: name } })
  await click('Continuer')
  for (const label of ['Qui êtes-vous et que faites-vous ?', 'Pour qui travaillez-vous ?', 'Qu’est-ce qui compte le plus pour vous ?']) {
    fireEvent.change(await screen.findByLabelText(label), { target: { value: 'Réponse' } })
  }
  await click('Continuer')
  await click('Créer l’espace')
}

test('créer un sous-espace crée son sous-dossier, et le renommer n’y touche pas', async () => {
  link('w1', 'Mes clients', folder)
  open('/espaces/w1')
  await button('Voir les nouveaux sous-dossiers')
  await createChild('Été : 2026')
  expect(await screen.findByText('Mes clients / Été - 2026')).toBeDefined()
  expect(folder.entries.has('Été - 2026')).toBe(true)

  await choose('Été : 2026', 'Modifier')
  fireEvent.change(await screen.findByLabelText('Nom de l’espace'), { target: { value: 'Hiver' } })
  await click('Enregistrer')
  expect(await screen.findByText('L’espace « Hiver » est modifié.')).toBeDefined()
  expect(await screen.findByText('Mes clients / Été - 2026')).toBeDefined()
  expect(folder.entries.has('Hiver')).toBe(false)
})

test('sans accès au dossier, le sous-espace est créé et son sous-dossier proposé ensuite', async () => {
  link('w1', 'Mes clients', folder)
  folder.permission = 'prompt'
  open('/espaces/w1')
  await button('Donner mon accord')
  await createChild('Martin')
  await screen.findByText('L’espace « Martin » est créé.')
  // Le nouvel espace s'ouvre juste après le message.
  await screen.findByRole('heading', { level: 2, name: 'Martin' })
  await click('Donner mon accord')
  await click('Créer le dossier « Martin »')
  expect(await screen.findByText('Mes clients / Martin')).toBeDefined()
  expect(folder.entries.has('Martin')).toBe(true)
})

test('un sous-espace sans dossier à son nom peut en choisir un autre', async () => {
  workspaces.push(space('w2', 'Famille Durand', 'w1'))
  link('w1', 'Mes clients', folder)
  open('/espaces/w2')
  await click('En choisir un autre')
  fireEvent.change(await screen.findByLabelText('Sous-dossier de « Mes clients »'), { target: { value: 'Durand' } })
  await click('Utiliser « Durand »')
  expect(await screen.findByText('Mes clients / Durand')).toBeDefined()
  expect(folder.entries.has('Famille Durand')).toBe(false)
})

test('un sous-espace déplacé laisse ses fichiers et cherche un dossier chez son nouveau parent', async () => {
  workspaces.push(space('w2', 'Dupont', 'w1'))
  const other = new FakeDirectory('Autres')
  link('w1', 'Mes clients', folder)
  link('w9', 'Autres', other)
  open('/espaces/w2')
  await screen.findByText('Mes clients / Dupont')
  const before = folder.tree()
  await choose('Dupont', 'Modifier')
  fireEvent.change(await screen.findByLabelText('Emplacement'), { target: { value: 'w9' } })
  expect(screen.getByText(/Vos fichiers resteront où ils sont/)).toBeDefined()
  await click('Enregistrer')
  expect(await button('Créer le dossier « Dupont »')).toBeDefined()
  expect(folder.tree()).toEqual(before)
  expect(other.tree()).toEqual({})
})

test('supprimer un espace rappelle que ses fichiers restent, et oublie l’association', async () => {
  link('w1', 'Mes clients', folder)
  const before = folder.tree()
  open('/espaces/w1')
  await button('Voir les nouveaux sous-dossiers')
  await choose('Clients', 'Supprimer')
  expect(await screen.findByText(/ses fichiers ne seront pas supprimés/)).toBeDefined()
  await click('Supprimer définitivement')
  await screen.findByText('L’espace « Clients » est supprimé.')
  await waitFor(() => expect(links.size).toBe(0))
  expect(folder.tree()).toEqual(before)
})

const launch = async (text = 'Un devis') => {
  fireEvent.change(await screen.findByLabelText('Votre demande'), { target: { value: text } })
  await click('Lancer l’assistant')
}
const openAssistant = () => open('/espaces/w1/assistants/a1')
const openFolder = async () => {
  link('w1', 'Mes clients', folder)
  openAssistant()
  await click('Choisir dans le dossier « Mes clients »')
}
const check = async (name: string) => fireEvent.click(await screen.findByRole('checkbox', { name }))
const fileOf = (name: string) => folder.entries.get(name) as FakeFile
const attach = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText('Fichiers à joindre (facultatif)'), { target: { files } })

test('seuls les fichiers cochés partent, dans leur version du moment', async () => {
  const read = vi.spyOn(FakeFile.prototype, 'getFile')
  await openFolder()
  expect((await screen.findByRole<HTMLInputElement>('checkbox', { name: 'prix.txt' })).checked).toBe(false)
  // On ne remonte pas au-dessus du dossier de l'espace.
  expect(screen.queryByRole('button', { name: '← Dossier parent' })).toBeNull()
  await check('prix.txt')
  await check('notes.txt')
  await click('Ouvrir le dossier Dupont')
  await check('devis.txt')
  const picked = within(screen.getByRole('list', { name: 'Fichiers choisis dans le dossier' }))
  expect(picked.getByText('Dupont / devis.txt')).toBeDefined()
  await click('Retirer notes.txt')
  await click('← Dossier parent')
  expect((await screen.findByRole<HTMLInputElement>('checkbox', { name: 'prix.txt' })).checked).toBe(true)
  expect(box('notes.txt').checked).toBe(false)
  // Rien n'est lu ni envoyé avant le lancement, et l'écran dit qui verra les fichiers.
  expect(read).not.toHaveBeenCalled()
  expect(calls).toEqual([])
  expect(screen.getByText(/conservés avec le résultat.*qui peuvent consulter cet assistant/)).toBeDefined()

  fileOf('prix.txt').content = 'Tulipes 4 €'
  await launch()
  await waitFor(() => expect(calls).toHaveLength(1))
  expect(calls[0]).toEqual({
    method: 'POST',
    url: '/api/assistants/a1/runs',
    body: [
      ['request', 'Un devis'],
      ['files', 'prix.txt', 'Tulipes 4 €'],
      ['files', 'devis.txt', 'Roses 3 €'],
    ],
  })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Retirer prix.txt' })).toBeNull())
  read.mockRestore()
})

test('un fichier joint à la main part avec ceux du dossier, et deux noms identiques sont numérotés', async () => {
  folder.entries.set('Devis.txt', new FakeFile('Devis.txt', 'Tarif'))
  await openFolder()
  await check('Devis.txt')
  await click('Ouvrir le dossier Dupont')
  await check('devis.txt')
  attach(new File(['Ailleurs'], 'devis.txt'))
  await launch()
  await waitFor(() => expect(calls).toHaveLength(1))
  expect(calls[0]!.body).toEqual([
    ['request', 'Un devis'],
    ['files', 'devis.txt', 'Ailleurs'],
    ['files', 'Devis (2).txt', 'Tarif'],
    ['files', 'devis (3).txt', 'Roses 3 €'],
  ])
})

test('un fichier disparu, trop lourd ou de trop empêche le lancement', async () => {
  for (const name of ['1', '2', '3', '4']) folder.entries.set(name, new FakeFile(name, name))
  await openFolder()
  for (const name of ['1', '2', '3', '4', 'prix.txt', 'notes.txt']) await check(name)
  await launch()
  expect(await screen.findByText('Joignez 5 fichiers au maximum.')).toBeDefined()
  await check('4')
  fileOf('prix.txt').gone = true
  await click('Lancer l’assistant')
  expect(await screen.findByText(/« prix.txt » n’est plus dans le dossier/)).toBeDefined()
  fileOf('prix.txt').gone = false
  fileOf('prix.txt').content = 'x'.repeat(10 * 1_024 * 1_024 + 1)
  await click('Lancer l’assistant')
  expect(await screen.findByText('« prix.txt » dépasse 10 Mo.')).toBeDefined()
  expect(calls).toEqual([])
})

test('un lancement refusé garde la demande et les fichiers choisis', async () => {
  refusal = { url: '/api/assistants/a1/runs', code: 429, status: 'too_many_runs' }
  await openFolder()
  await check('prix.txt')
  await launch()
  expect(await screen.findByRole('alert')).toBeDefined()
  expect(screen.getByLabelText<HTMLTextAreaElement>('Votre demande').value).toBe('Un devis')
  expect(await button('Retirer prix.txt')).toBeDefined()
})

test('changer d’organisation oublie les fichiers choisis', async () => {
  organizations = [organization, { id: 'org-2', name: 'Pain' }]
  await openFolder()
  await check('prix.txt')
  expect(await button('Retirer prix.txt')).toBeDefined()
  const select = screen.getByLabelText('Organisation affichée')
  fireEvent.change(select, { target: { value: 'org-2' } })
  fireEvent.change(select, { target: { value: 'org-1' } })
  expect(await screen.findByLabelText('Votre demande')).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Retirer prix.txt' })).toBeNull()
})

test('un dossier vide le dit, et un dossier de 1 000 fichiers s’affiche', async () => {
  for (let count = 1; count <= 1_000; count++) folder.entries.set(`photo ${count}.jpg`, new FakeFile(`photo ${count}.jpg`))
  await openFolder()
  await waitFor(() => expect(screen.getAllByRole('checkbox')).toHaveLength(1_002))
  await click('Ouvrir le dossier Durand')
  expect(await screen.findByText('Ce dossier est vide.')).toBeDefined()
})

test('ranger deux fois un résultat ne remplace rien, et le téléchargement reste', async () => {
  const before = folder.tree()
  link('w1', 'Mes clients', folder)
  openAssistant()
  await click('Ranger dans le dossier')
  expect(await screen.findByText('Rangé dans « Mes clients / Devis - mariage » : Réponse du 2026-12-28.txt, devis.pdf.')).toBeDefined()
  await click('Ranger dans le dossier')
  expect(await screen.findByText(/Réponse du 2026-12-28 \(2\).txt, devis \(2\).pdf/)).toBeDefined()
  expect(folder.tree()).toEqual({
    ...before,
    'Devis - mariage': {
      'Réponse du 2026-12-28.txt': 'Voici le devis.',
      'devis.pdf': 'PDF',
      'Réponse du 2026-12-28 (2).txt': 'Voici le devis.',
      'devis (2).pdf': 'PDF',
    },
  })
  expect(await button('Télécharger devis.pdf')).toBeDefined()
  expect(calls).toEqual([])
})

test('le résultat d’un collègue se range sans le droit de lancer, sous le nom actuel de l’assistant', async () => {
  claims = ['WORKSPACE:READ', 'ASSISTANT:READ']
  runs = [{ ...done, author: 'Alex', mine: false }]
  assistant.name = 'Factures'
  folder.entries.set('Devis - mariage', new FakeDirectory('Devis - mariage', { 'ancien.txt': 'Ancien' }))
  link('w1', 'Mes clients', folder)
  openAssistant()
  await click('Ranger dans le dossier')
  expect(await screen.findByText(/^Rangé dans « Mes clients \/ Factures »/)).toBeDefined()
  expect(folder.tree()['Devis - mariage']).toEqual({ 'ancien.txt': 'Ancien' })
  expect(screen.queryByLabelText('Votre demande')).toBeNull()
})

test('un travail en cours, en échec ou sans résultat ne se range pas', async () => {
  const empty = { answer: null, files: [] }
  runs = [
    { ...done, ...empty, id: 'r2', status: 'running' },
    { ...done, ...empty, id: 'r3', status: 'failed', failure: 'no_credit' },
    { ...done, ...empty, id: 'r4' },
  ]
  await openFolder()
  expect(await screen.findByText('L’IA a terminé sans rien répondre.')).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Ranger dans le dossier' })).toBeNull()
})

test('un rangement impossible est expliqué, et le résultat reste', async () => {
  link('w1', 'Mes clients', folder)
  folder.permission = 'prompt'
  folder.answer = 'denied'
  openAssistant()
  await click('Ranger dans le dossier')
  expect(await screen.findByText(/n’a pas reçu votre accord. Le résultat reste disponible ici/)).toBeDefined()
  folder.answer = 'granted'
  refusal = { url: '/api/runs/r1/files/f2', code: 500, status: 'internal_error' }
  await click('Ranger dans le dossier')
  expect(await screen.findByText(/Rien n’a été rangé/)).toBeDefined()
  expect(folder.entries.has('Devis - mariage')).toBe(false)
  refusal = undefined
  FakeFile.writeError = 'QuotaExceededError'
  await click('Ranger dans le dossier')
  expect(await screen.findByText(/plus assez de place sur le disque. « Réponse du 2026-12-28.txt » n’a pas été rangé : un fichier vide/)).toBeDefined()
  FakeFile.writeError = 'AbortError'
  await click('Ranger dans le dossier')
  expect(await screen.findByText(/juge ce fichier dangereux/)).toBeDefined()
  expect(screen.getByText('Voici le devis.')).toBeDefined()
  FakeFile.writeError = undefined
  folder.gone = true
  await click('Ranger dans le dossier')
  expect(await screen.findByText(/Le dossier de l’espace est introuvable. Le résultat reste/)).toBeDefined()
})

test('sans dossier associé, l’assistant s’utilise comme avant et propose d’en associer un', async () => {
  openAssistant()
  expect(await screen.findByText(/Associez un dossier de cet ordinateur à l’espace/)).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Ranger dans le dossier' })).toBeNull()
  expect(await button('Télécharger devis.pdf')).toBeDefined()
  attach(new File(['Ailleurs'], 'liste.txt'))
  await launch()
  await waitFor(() => expect(calls[0]?.body).toEqual([['request', 'Un devis'], ['files', 'liste.txt', 'Ailleurs']]))
})

test('l’accord se redonne depuis l’assistant, sans perdre la demande', async () => {
  link('w1', 'Mes clients', folder)
  folder.permission = 'prompt'
  folder.answer = 'denied'
  openAssistant()
  fireEvent.change(await screen.findByLabelText('Votre demande'), { target: { value: 'Un devis' } })
  await click('Donner accès au dossier « Mes clients »')
  expect(await screen.findByText(/Vous pouvez joindre vos fichiers ci-dessus/)).toBeDefined()
  folder.answer = 'granted'
  await click('Donner accès au dossier « Mes clients »')
  expect(await button('Choisir dans le dossier « Mes clients »')).toBeDefined()
  expect(screen.getByLabelText<HTMLTextAreaElement>('Votre demande').value).toBe('Un devis')
})

test('un dossier introuvable ou un sous-espace pas encore relié est expliqué, même sans pouvoir lancer', async () => {
  link('w1', 'Mes clients', folder)
  folder.gone = true
  openAssistant()
  expect(await screen.findByText(/Le dossier « Mes clients » est introuvable/)).toBeDefined()

  cleanup()
  folder.gone = false
  claims = ['WORKSPACE:READ', 'ASSISTANT:READ']
  workspaces.push(space('w2', 'Nouveau', 'w1'))
  assistant.workspace = { id: 'w2', name: 'Nouveau' }
  openAssistant()
  expect(await screen.findByText(/L’espace « Nouveau » n’a pas encore de dossier/)).toBeDefined()
  expect(screen.getAllByRole('link', { name: 'Nouveau' }).at(-1)!.getAttribute('href')).toBe('/espaces/w2')
})

test('rien n’est dit du dossier si les espaces ne peuvent pas être lus', async () => {
  link('w1', 'Mes clients', folder)
  const quiet = async () => {
    openAssistant()
    expect(await button('Télécharger devis.pdf')).toBeDefined()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByText(/dossier de cet ordinateur|Choisir dans le dossier|Ranger dans/)).toBeNull()
    cleanup()
  }
  refusal = { url: '/api/workspaces', code: 500, status: 'internal_error' }
  await quiet()
  refusal = undefined
  claims = claims.filter((claim) => claim !== 'WORKSPACE:READ')
  await quiet()
  claims.push('WORKSPACE:READ')
  vi.stubGlobal('showDirectoryPicker', undefined)
  Reflect.deleteProperty(window, 'showDirectoryPicker')
  await quiet()
})

test.each([
  ['Été 2026', 'Été 2026'],
  ['a/b\\c:d*e?"<>|', 'a-b-c-d-e-----'],
  ['..', 'Sans nom'],
  ['fin. ', 'fin'],
  ['CON', 'CON-'],
  ['aux.txt', 'aux-.txt'],
  ['Console', 'Console'],
  [`${'x'.repeat(200)}.pdf`, `${'x'.repeat(96)}.pdf`],
  [`${'x'.repeat(99)}. suite`, 'x'.repeat(99)],
])('le nom « %s » devient « %s »', (name, expected) => {
  expect(safeName(name)).toBe(expected)
})

test('un numéro libre se place avant l’extension', () => {
  expect(freeName('devis.pdf', ['notes.txt'])).toBe('devis.pdf')
  expect(freeName('devis.pdf', ['DEVIS.pdf', 'devis (2).pdf'])).toBe('devis (3).pdf')
  expect(freeName('LISEZMOI', ['LISEZMOI'])).toBe('LISEZMOI (2)')
})
