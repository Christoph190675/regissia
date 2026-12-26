import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

const MAILBOX = 'http://127.0.0.1:8025/api/v1'

export const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
export const button = (page: Page, name: string) => page.getByRole('button', { name })

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.html)}`)).toEqual([])
}

/** Attend l'e-mail envoyé à cette adresse et renvoie le lien qu'il contient. */
export async function linkFor(address: string, subject: string): Promise<string> {
  let link: string | undefined
  await expect(async () => {
    const query = encodeURIComponent(`to:${address} subject:"${subject}"`)
    const list = await (await fetch(`${MAILBOX}/search?query=${query}`)).json()
    const email = await (await fetch(`${MAILBOX}/message/${list.messages[0].ID}`)).json()
    link = /http\S+/.exec(email.Text)?.[0]
    expect(link).toBeDefined()
  }).toPass({ timeout: 10_000 })
  return link!
}
