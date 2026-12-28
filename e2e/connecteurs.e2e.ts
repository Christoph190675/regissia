import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { button, expectAccessible, heading, startWithSpace } from './helpers.ts'

const file = (content: string) => ({ name: 'composant.js', mimeType: 'text/javascript', buffer: Buffer.from(content) })

async function addConnector(page: Page, app: string, name: string) {
  await button(page, 'Ajouter un connecteur').click()
  await page.getByRole('radio', { name: app }).check()
  await page.getByLabel('Nom du connecteur').fill(name)
  await page.getByLabel('Clé d’API').fill('sk-fleurs-essai-1234')
  await expectAccessible(page)
  await button(page, 'Continuer').click()
  await expect(page.getByLabel('Modèle')).toBeFocused()
  await button(page, 'Enregistrer').click()
  await expect(page.getByText(`« ${name} » est connecté.`)).toBeVisible()
}

async function chooseConnector(page: Page, option: string) {
  await page.getByLabel('Connecteur (facultatif)').selectOption({ label: option })
  await button(page, 'Continuer').click()
}

async function launch(page: Page, request: string) {
  await page.getByLabel('Votre demande').fill(request)
  await button(page, 'Lancer l’assistant').click()
  await expect(page.getByText(/^Voici le résultat de devis-/).first()).toBeVisible({ timeout: 20_000 })
}

test('Gemini, puis un composant installé, remplacé et retiré', async ({ page }) => {
  test.setTimeout(120_000)
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  let template = ''
  let assistant = ''

  await test.step('compte et espace', () => startWithSpace(page))

  await test.step('un connecteur vers Gemini', async () => {
    await link('Connecteurs').click()
    await expect(heading(page, 'Connecteurs')).toBeFocused()
    await addConnector(page, 'Gemini', 'Google')
  })

  await test.step('le modèle s’installe, après avoir montré ses adresses', async () => {
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      button(page, 'Télécharger un modèle à compléter').click(),
    ])
    template = await readFile(await saved.path(), 'utf8')
    await button(page, 'Installer un composant').click()
    const input = page.getByLabel('Fichier du composant')
    await expect(input).toBeFocused()
    await input.setInputFiles(file('Bonjour à tous'))
    await button(page, 'Continuer').click()
    await expect(page.getByText(/n’est pas un composant/)).toBeVisible()
    await expectAccessible(page)
    await input.setInputFiles(file(template))
    await button(page, 'Continuer').click()
    await expect(page.getByText(/se présente comme Exemple/)).toBeFocused()
    await expect(page.getByRole('listitem').filter({ hasText: /^api\.exemple\.test$/ })).toBeVisible()
    await expectAccessible(page)
    await button(page, 'Accepter et installer').click()
    await expect(page.getByText(/Exemple est installé/)).toBeVisible()
    await expectAccessible(page)
    await addConnector(page, 'Exemple', 'Atelier')
  })

  await test.step('un assistant lancé par Gemini, sans envoi', async () => {
    await link('Espaces de travail').click()
    await button(page, 'Créer un assistant').click()
    await page.getByLabel('Nom de l’assistant').fill('Devis')
    await page.getByLabel('Description').fill('Prépare les devis')
    await chooseConnector(page, 'Google (Gemini, Essai gemini-3.8-flash)')
    for (let question = 1; question <= 6; question++) {
      await page.getByRole('group', { name: `Exemples pour la question ${question}` }).getByRole('button').first().click()
    }
    await button(page, 'Continuer').click()
    await button(page, 'Créer l’assistant').click()
    await expect(heading(page, 'Devis')).toBeFocused()
    assistant = page.url()
    await expect(page.getByText(/transmis à chaque lancement/)).toBeVisible()
    await expect(page.getByText(/lit que les textes et les images/)).toBeVisible()
    await expect(button(page, 'Envoyer à l’IA')).toHaveCount(0)
    await expectAccessible(page)
    await launch(page, 'Un devis')
  })

  await test.step('le même, avec le composant installé', async () => {
    await button(page, 'Modifier l’assistant').click()
    await chooseConnector(page, 'Atelier (Exemple, Modèle exemple-1), installé par votre organisation')
    await button(page, 'Continuer').click()
    await button(page, 'Enregistrer').click()
    await expect(page.getByText('L’assistant est modifié.')).toBeVisible()
    await launch(page, 'Un devis')
    await expect(page.getByText(/avec Atelier \(Exemple/)).toBeVisible({ timeout: 20_000 })
    await expectAccessible(page)
  })

  await test.step('une adresse ajoutée demande de ressaisir la clé', async () => {
    await link('Connecteurs').click()
    await button(page, 'Remplacer').and(page.getByText('Remplacer', { exact: true })).click()
    await page
      .getByLabel('Fichier du composant')
      .setInputFiles(file(template.replace("['api.exemple.test']", "['api.exemple.test', 'fichiers.exemple.test']")))
    await button(page, 'Continuer').click()
    await expect(page.getByText('Nouvelle', { exact: true })).toBeVisible()
    await expectAccessible(page)
    await button(page, 'Accepter et remplacer').click()
    await expect(page.getByText('Clé à ressaisir')).toBeVisible()
    await button(page, 'Ressaisir la clé').click()
    await page.getByLabel('Clé d’API').fill('sk-fleurs-essai-5678')
    await expectAccessible(page)
    await button(page, 'Continuer').click()
    await button(page, 'Enregistrer').click()
    await expect(page.getByText('La clé de « Atelier » est remplacée.')).toBeVisible()
    await expect(page.getByText('Clé à ressaisir')).toHaveCount(0)
  })

  await test.step('retiré, il laisse l’assistant et ses résultats', async () => {
    await button(page, 'Retirer').click()
    await expect(page.getByText(/^Retirer ce composant \? Utilisé par un connecteur et un assistant/)).toBeFocused()
    await expectAccessible(page)
    await button(page, 'Retirer le composant').click()
    await expect(page.getByText('Plus pris en charge')).toBeVisible()
    await expectAccessible(page)
    await page.goto(assistant)
    await expect(page.getByText(/Exemple n’est plus pris en charge/)).toBeVisible()
    await expect(page.getByText(/avec Atelier \(Exemple/)).toBeVisible()
    await expect(button(page, 'Lancer l’assistant')).toHaveCount(0)
    await expectAccessible(page)
  })
})
