import { randomUUID } from 'node:crypto'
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

/** Crée un compte, son organisation et l'espace « Clients », avec un contexte complet. */
export async function startWithSpace(page: Page) {
  const address = `e2e-${randomUUID()}@example.com`
  const password = `phrase de passe ${randomUUID()}`
  const link = (name: string) => page.getByRole('link', { name })
  await page.goto('/inscription')
  await page.getByLabel('Prénom').fill('Camille')
  await page.getByLabel('Nom de l’organisation').fill('Fleurs')
  await page.getByLabel('E-mail').fill(address)
  await page.getByLabel('Mot de passe', { exact: true }).fill(password)
  await page.getByRole('checkbox').check()
  await button(page, 'Créer mon compte').click()
  await page.goto(await linkFor(address, 'Confirmez votre adresse e-mail'))
  await link('Se connecter').click()
  await page.getByLabel('E-mail').fill(address)
  await page.getByLabel('Mot de passe', { exact: true }).fill(password)
  await button(page, 'Se connecter').click()
  await expect(heading(page, 'Bonjour Camille')).toBeVisible()
  await link('Ouvrir mes espaces de travail').click()
  await button(page, '+ Ajouter un espace').click()
  await page.getByLabel('Nom de l’espace').fill('Clients')
  await button(page, 'Continuer').click()
  await page.getByLabel('Qui êtes-vous et que faites-vous ?').fill('Une fleuriste')
  await button(page, 'Des particuliers').click()
  await button(page, 'Gagner du temps').click()
  await button(page, 'Continuer').click()
  await button(page, 'Créer l’espace').click()
  await expect(page.getByText('L’espace « Clients » est créé.')).toBeVisible()
}

/** Remplit les six textes d'une compétence avec les exemples, jusqu'à sa relecture. */
export async function fillCompetence(page: Page, name: string) {
  await page.getByLabel('Nom de la compétence').fill(name)
  for (const section of ['Quand l’utiliser', 'Activité', 'Destinataires', 'Vérifications', 'Limites']) {
    await page.getByRole('group', { name: `Exemples : ${section}` }).getByRole('button').first().click()
  }
  await button(page, 'Continuer').click()
  await expect(page.getByText(/^Voici la compétence/)).toBeFocused()
}

/** Dans le parcours d'un assistant : crée une compétence sur place, qui se retrouve cochée. */
export async function addCompetence(page: Page, name: string) {
  await button(page, 'Créer une compétence').click()
  await fillCompetence(page, name)
  await button(page, 'Créer la compétence').click()
  await expect(page.getByRole('checkbox', { name })).toBeChecked()
}

/** Dans le parcours d'un assistant : quitte l'étape des compétences pour celle des outils, la dernière. */
export async function goToTools(page: Page) {
  await expect(page.getByText(/^Cochez ce que cet assistant/)).toBeVisible()
  await button(page, 'Continuer').click()
  await expect(page.getByText(/^Facultatif\. Cochez/)).toBeFocused()
}
