import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const MAILBOX = 'http://127.0.0.1:8025/api/v1'

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })
const button = (page: Page, name: string) => page.getByRole('button', { name })

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => `${id} : ${nodes.map((node) => node.html)}`)).toEqual([])
}

/** Attend l'e-mail envoyé à cette adresse et renvoie le lien qu'il contient. */
async function linkFor(address: string, subject: string): Promise<string> {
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

const publicPages = [
  '/connexion',
  '/inscription',
  '/verifier-email',
  '/mot-de-passe-oublie',
  '/nouveau-mot-de-passe#token=essai',
  '/conditions',
  '/confidentialite',
  '/nulle-part',
]

test('les pages publiques sont accessibles', async ({ page }) => {
  for (const path of publicPages) {
    await test.step(path, async () => {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectAccessible(page)
    })
  }
})

test('un compte, de sa création à sa suppression', async ({ page }) => {
  const address = `e2e-${randomUUID()}@example.com`
  const password = `phrase de passe ${randomUUID()}`
  const newPassword = `autre phrase ${randomUUID()}`

  await test.step('inscription, avec des erreurs puis sans', async () => {
    await page.goto('/connexion')
    await page.getByRole('link', { name: 'Créer un compte' }).click()
    await expect(heading(page, 'Créer un compte')).toBeFocused()
    await button(page, 'Créer mon compte').click()
    await expect(page.getByLabel('Prénom')).toBeFocused()
    await expectAccessible(page)

    await page.getByLabel('Prénom').fill('Camille')
    await page.getByLabel('Nom de l’organisation').fill('Fleurs de Camille')
    await page.getByLabel('E-mail').fill(address)
    await page.getByLabel('Mot de passe', { exact: true }).fill(password)
    await page.getByRole('checkbox').check()
    await button(page, 'Créer mon compte').click()
    await expect(page.getByText(address)).toBeVisible()
    await expectAccessible(page)
  })

  await test.step('confirmation puis connexion', async () => {
    await page.goto(await linkFor(address, 'Confirmez votre adresse e-mail'))
    await page.getByRole('link', { name: 'Se connecter' }).click()
    await page.getByLabel('E-mail').fill(address)
    await page.getByLabel('Mot de passe', { exact: true }).fill(password)
    await button(page, 'Se connecter').click()
    await expect(button(page, 'Se déconnecter')).toBeVisible()
    await expectAccessible(page)
    await page.reload()
    await expect(button(page, 'Se déconnecter')).toBeVisible()
  })

  await test.step('mot de passe oublié', async () => {
    await button(page, 'Se déconnecter').click()
    await page.getByRole('link', { name: 'Mot de passe oublié' }).click()
    await expect(heading(page, 'Mot de passe oublié')).toBeFocused()
    await page.getByLabel('E-mail').fill(address)
    await page.locator('form button[type=submit]').click()
    await page.goto(await linkFor(address, 'Choisissez un nouveau mot de passe'))
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword)
    await button(page, 'Enregistrer').click()
    await page.getByRole('link', { name: 'Se connecter' }).click()
    await page.getByLabel('E-mail').fill(address)
    await page.getByLabel('Mot de passe', { exact: true }).fill(newPassword)
    await button(page, 'Se connecter').click()
  })

  await test.step('rôles, une fois SUPER_ADMIN', async () => {
    await expect(button(page, 'Se déconnecter')).toBeVisible()
    expect(await (await page.request.get('/api/accounts')).json()).toMatchObject({ accounts: [{ email: address }] })
    execSync(`npm run super-admin -- ${address}`, { cwd: '..' })
    await page.reload()
    await page.getByRole('link', { name: 'Comptes' }).click()
    await expect(heading(page, 'Comptes utilisateurs')).toBeFocused()
    await page.getByLabel('Nom ou e-mail').fill(address)
    await button(page, 'Rechercher').click()
    await expect(page.locator('details')).toHaveCount(1)
    await page.locator('summary').click()
    await expect(page.getByLabel('Super administrateur')).toBeChecked()
    await expect(page.locator('summary').getByText('regissia', { exact: true })).toBeVisible()
    await expectAccessible(page)
  })

  await test.step('suppression du compte', async () => {
    await page.getByRole('link', { name: 'Mon compte' }).click()
    await button(page, 'Je veux supprimer mon compte').click()
    await expectAccessible(page)
    await page.getByLabel('Mot de passe pour confirmer', { exact: true }).fill(newPassword)
    await button(page, 'Supprimer définitivement').click()
    await expect(heading(page, 'Se connecter')).toBeVisible()
  })
})
