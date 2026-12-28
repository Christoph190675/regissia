import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'
import type { Competence, ListedCompetence } from './competences.ts'

type Answer = { code?: number; body: object }
let calls: { method: string; url: string; body: unknown }[]
let replies: Record<string, Answer>
let claims: string[]
let competences: ListedCompetence[]
let competence: Competence
let organization: { id: string; name: string }
let organizations: { id: string; name: string }[] | undefined

const all = ['READ', 'CREATE', 'WRITE', 'DELETE', 'EXPORT'].map((claim) => `ASSISTANT:${claim}`)
const texts = {
  name: 'Chiffrage',
  description: 'Quand un client demande un prix',
  activity: 'Préparer un devis',
  audience: 'Mes clients',
  checks: 'Les montants',
  limits: 'Ne rien inventer',
}
const listed = { id: 's1', name: 'Chiffrage', description: texts.description, complete: true, assistants: 2 }

beforeEach(() => {
  calls = []
  replies = {}
  claims = ['WORKSPACE:READ', ...all]
  organization = { id: 'org-1', name: 'Fleurs' }
  organizations = undefined
  competences = [listed, { ...listed, id: 's2', name: 'Rélance', assistants: 0, complete: false }]
  competence = {
    ...texts,
    id: 's1',
    complete: true,
    text: 'Consignes à coller',
    assistants: [
      { id: 'a1', name: 'Devis', workspace: { id: 'w1', name: 'Clients' } },
      { id: 'a2', name: 'Accueil', workspace: { id: 'w2', name: 'Boutique' } },
    ],
  }
  sessionStorage.clear()
  vi.stubGlobal('scrollTo', () => {})
  URL.createObjectURL = () => 'blob:essai'
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = vi.fn()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const reply = replies[`${method} ${url}`]
    if (method !== 'GET') calls.push({ method, url, body: init.body && JSON.parse(String(init.body)) })
    if (reply) return Response.json(reply.body, { status: reply.code ?? 200 })
    const user = { name: 'Camille', email: 'camille@example.com', organization, organizations, roles: [], claims }
    if (url === '/api/account/me') return Response.json({ status: 'ok', user })
    if (url === '/api/competences' && method === 'GET') return Response.json({ status: 'ok', organization, competences })
    if (url === '/api/competences/s1' && method === 'GET') return Response.json({ status: 'ok', organization, competence })
    return Response.json({ status: 'ok' })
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
const openCompetence = async () => {
  open('/competences/s1')
  await screen.findByRole('heading', { level: 1, name: 'Chiffrage' })
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const refusal = (code: number, status: string): Answer => ({ code, body: { status } })

test('créer une compétence : six textes, relecture, correction, puis sa page', async () => {
  competences = []
  replies['POST /api/competences/preview'] = { body: { status: 'ok', text: 'Texte relu' } }
  open('/competences')
  expect(await screen.findByText('Aucune compétence pour l’instant.')).toBeDefined()
  click('Créer une compétence')
  type('Nom de la compétence', ' Chiffrage ')
  type(/^Description/, texts.description)
  type(/^Activité/, texts.activity)
  type(/^Vérifications/, texts.checks)
  type(/^Limites/, 'x'.repeat(2_001))
  click('Continuer')
  // Chaque champ à corriger est signalé, et le reste est conservé.
  expect(await screen.findAllByText('Remplissez cette rubrique pour continuer.')).toHaveLength(1)
  expect(screen.getByText('2001 caractères, pour 2000 au maximum.')).toBeDefined()
  expect(screen.getByLabelText<HTMLTextAreaElement>(/^Activité/).value).toBe(texts.activity)
  expect(calls).toEqual([])
  fireEvent.click(within(screen.getByRole('group', { name: 'Exemples : Destinataires' })).getByText('Moi seulement'))
  type(/^Limites/, texts.limits)
  click('Continuer')
  expect(await screen.findByText('Texte relu')).toBeDefined()

  click('Retour')
  type(/^Destinataires/, texts.audience)
  click('Continuer')
  await screen.findByText('Texte relu')
  replies['POST /api/competences'] = refusal(409, 'name_taken')
  click('Créer la compétence')
  expect(await screen.findByText('Une compétence de votre organisation porte déjà ce nom.')).toBeDefined()
  expect(screen.getByLabelText<HTMLTextAreaElement>(/^Limites/).value).toBe(texts.limits)

  click('Continuer')
  await screen.findByText('Texte relu')
  replies['POST /api/competences'] = { body: { status: 'ok', id: 's1' } }
  click('Créer la compétence')
  expect(await screen.findByText('La compétence « Chiffrage » est créée.')).toBeDefined()
  expect(calls.at(-1)).toEqual({ method: 'POST', url: '/api/competences', body: texts })
})

test('annuler une création n’enregistre rien', async () => {
  open('/competences')
  fireEvent.click(await screen.findByRole('button', { name: 'Créer une compétence' }))
  type('Nom de la compétence', 'Chiffrage')
  click('Annuler')
  expect(screen.queryByLabelText('Nom de la compétence')).toBeNull()
  expect(calls).toEqual([])
})

test('la liste montre l’usage de chaque compétence et se cherche par nom', async () => {
  open('/competences')
  expect((await screen.findByRole('link', { name: 'Chiffrage' })).getAttribute('href')).toBe('/competences/s1')
  expect(screen.getByText('2 assistants l’utilisent.')).toBeDefined()
  expect(screen.getByText('Aucun assistant ne l’utilise.')).toBeDefined()
  expect(screen.getByText('À compléter')).toBeDefined()
  type('Chercher par nom', 'relance')
  expect(screen.queryByRole('link', { name: 'Chiffrage' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Rélance' })).toBeDefined()
  type('Chercher par nom', 'zzz')
  expect(screen.getByText('Aucune compétence ne porte ce nom.')).toBeDefined()
})

test('modifier nomme les assistants concernés et n’envoie que ce qui change', async () => {
  replies['POST /api/competences/preview'] = { body: { status: 'ok', text: 'Texte relu' } }
  await openCompetence()
  expect(screen.getByRole('link', { name: 'Devis' }).getAttribute('href')).toBe('/espaces/w1/assistants/a1')
  click('Modifier la compétence')
  type(/^Limites/, 'Une page')
  click('Continuer')
  expect(await screen.findByText(/Ce changement concerne : Devis \(Clients\), Accueil \(Boutique\)/)).toBeDefined()
  click('Enregistrer')
  expect(await screen.findByText('La compétence est modifiée.')).toBeDefined()
  expect(calls.at(-1)).toEqual({ method: 'PATCH', url: '/api/competences/s1', body: { limits: 'Une page' } })
})

test('une ancienne mission signale ses rubriques vides et les demande à la modification', async () => {
  competence = { ...competence, complete: false, audience: '', checks: '', limits: '' }
  await openCompetence()
  expect(screen.getAllByText('À compléter')).toHaveLength(3)
  expect(screen.getByRole('button', { name: 'Télécharger la compétence' })).toBeDefined()
  click('Modifier la compétence')
  click('Continuer')
  expect(await screen.findAllByText('Remplissez cette rubrique pour continuer.')).toHaveLength(3)
})

test('supprimer nomme les assistants qui la perdent et rappelle les copies exportées', async () => {
  await openCompetence()
  click('Supprimer la compétence')
  expect(screen.getByText(/Les copies déjà envoyées ou importées dans une IA y resteront/)).toBeDefined()
  expect(screen.getByText('Ces assistants la perdront : Devis (Clients), Accueil (Boutique).')).toBeDefined()
  click('Supprimer définitivement')
  expect(await screen.findByRole('heading', { level: 1, name: 'Compétences' })).toBeDefined()
  expect(calls).toEqual([{ method: 'DELETE', url: '/api/competences/s1', body: undefined }])
})

test('télécharger explique comment l’ajouter à chaque IA', async () => {
  await openCompetence()
  click('Télécharger la compétence')
  expect(await screen.findByText(/Le fichier est téléchargé/)).toBeDefined()
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce()
  for (const app of ['Claude', 'ChatGPT', 'Gemini']) expect(screen.getByText(`Ajouter à ${app}`)).toBeDefined()
})

test('copier le texte le confirme, ou le montre si le navigateur refuse', async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error('refus')).mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  await openCompetence()
  click('Copier le texte')
  expect(await screen.findByText(/Votre navigateur refuse la copie/)).toBeDefined()
  expect(screen.getByLabelText<HTMLTextAreaElement>('Texte à copier').value).toBe('Consignes à coller')
  click('Copier le texte')
  expect(await screen.findByText(/Le texte est copié/)).toBeDefined()
  expect(writeText).toHaveBeenLastCalledWith('Consignes à coller')
  expect(screen.queryByLabelText('Texte à copier')).toBeNull()
})

test('sans droit, les actions et la page sont cachées', async () => {
  claims = ['WORKSPACE:READ', 'ASSISTANT:READ']
  await openCompetence()
  for (const name of ['Modifier la compétence', 'Supprimer la compétence', 'Télécharger la compétence', 'Copier le texte']) {
    expect(screen.queryByRole('button', { name })).toBeNull()
  }
  fireEvent.click(screen.getByRole('link', { name: 'Compétences' }))
  await screen.findByRole('link', { name: 'Chiffrage' })
  expect(screen.queryByRole('button', { name: 'Créer une compétence' })).toBeNull()
  cleanup()
  claims = ['WORKSPACE:READ']
  open('/competences')
  expect(await screen.findByRole('link', { name: 'Revenir à l’accueil' })).toBeDefined()
  expect(screen.queryByRole('link', { name: 'Compétences' })).toBeNull()
})

test('une compétence disparue le dit', async () => {
  replies['GET /api/competences/s1'] = refusal(404, 'not_found')
  open('/competences/s1')
  expect(await screen.findByRole('heading', { name: 'Compétence introuvable' })).toBeDefined()
})

test('changer d’organisation referme la création en cours', async () => {
  const pains = { id: 'org-2', name: 'Pains' }
  organizations = [organization, pains]
  open('/competences')
  fireEvent.click(await screen.findByRole('button', { name: 'Créer une compétence' }))
  const picker = screen.getByLabelText('Organisation affichée')
  organization = pains
  competences = []
  fireEvent.change(picker, { target: { value: 'org-2' } })
  await waitFor(() => expect(screen.queryByLabelText('Nom de la compétence')).toBeNull())
  expect(await screen.findByText('Aucune compétence pour l’instant.')).toBeDefined()
})
