import { expect } from 'vitest'
import type { Account, createTeam } from './team.ts'

type Team = Pick<ReturnType<typeof createTeam>, 'call' | 'status'>

/** Suit la page d'accord d'une fausse application, et rend ce qu'elle renvoie à Regissia. */
export async function decide(url: string, decision = 'oui', compte = 'camille') {
  const page = new URL(url)
  page.searchParams.set('decision', decision)
  page.searchParams.set('compte', compte)
  const response = await fetch(page, { redirect: 'manual' })
  expect(response.status).toBe(302)
  const back = new URL(response.headers.get('location')!)
  expect(back.origin + back.pathname).toBe('http://localhost:5173/outils/retour')
  return Object.fromEntries(back.searchParams) as { state: string; code?: string; error?: string }
}

export function createToolTeam({ call, status }: Team) {
  const activate = (account: Account, tool: string) => status(account, 'PUT', `/tools/${tool}`)
  const begin = async (account: Account, tool: string, organizationId?: string) => {
    const { code, body } = await call(account, 'POST', `/tool-accounts/${tool}/link`, undefined, organizationId)
    expect([code, body.status]).toEqual([200, 'ok'])
    return body.url as string
  }
  const finish = (account: Account, answer: object, organizationId?: string) =>
    status(account, 'POST', '/tool-accounts/finish', answer, organizationId)
  /** Relie un compte, qui porte par défaut le nom donné. */
  const link = async (account: Account, tool: string, compte = 'camille') => {
    expect(await finish(account, await decide(await begin(account, tool), 'oui', compte))).toEqual([200, 'ok'])
  }
  return { activate, begin, finish, link }
}
