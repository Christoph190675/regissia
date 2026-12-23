import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from './App.tsx'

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

test('l’accueil confirme que le serveur répond', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }))
  open('/')
  expect(await screen.findByText('Le serveur et la base de données répondent.')).toBeDefined()
})

test('l’accueil signale une panne', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }))
  open('/')
  expect(await screen.findByText('Le serveur ou la base de données ne répond pas.')).toBeDefined()
})

test('une adresse inconnue propose de revenir à l’accueil', () => {
  open('/nulle-part')
  expect(screen.getByRole('link', { name: 'Revenir à l’accueil' }).getAttribute('href')).toBe('/')
})
