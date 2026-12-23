import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'

let calls: { url: string; body: unknown }[]
let reply: { code: number; status: string }

beforeEach(() => {
  calls = []
  reply = { code: 200, status: 'ok' }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) })
    return Response.json({ status: reply.status }, { status: reply.code })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

function fillSignUp(password = 'une phrase assez longue') {
  fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: ' Camille ' } })
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'camille@example.com' } })
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: password } })
  fireEvent.click(screen.getByRole('checkbox'))
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

test('une adresse inconnue propose de revenir à l’accueil', () => {
  open('/nulle-part')
  expect(screen.getByRole('link', { name: 'Revenir à l’accueil' }).getAttribute('href')).toBe('/')
})

test('l’inscription explique chaque champ manquant sans appeler le serveur', () => {
  open('/inscription')
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'trop court' } })
  click('Créer mon compte')
  expect(screen.getByText('Indiquez votre prénom.')).toBeDefined()
  expect(screen.getByText(/Il manque 5 caractères/)).toBeDefined()
  expect(screen.getByText('Acceptez les conditions pour créer un compte.')).toBeDefined()
  expect(document.activeElement).toBe(screen.getByLabelText('Prénom'))
  expect(calls).toEqual([])
})

test('l’inscription mène à la page de vérification', async () => {
  open('/inscription')
  fillSignUp()
  click('Créer mon compte')
  expect(await screen.findByRole('heading', { name: 'Vérifiez vos e-mails' })).toBeDefined()
  expect(screen.getByText('camille@example.com')).toBeDefined()
  expect(calls).toEqual([
    {
      url: '/api/account/sign-up',
      body: {
        name: 'Camille',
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
  fillSignUp('motdepassemotdepasse')
  click('Créer mon compte')
  expect(await screen.findByText(/fuite de données connue/)).toBeDefined()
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
