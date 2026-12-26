import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { button, expectAccessible, heading, linkFor } from './helpers.ts'

test('un assistant, de sa création à son résultat', async ({ page }) => {
  const address = `e2e-${randomUUID()}@example.com`
  const password = `phrase de passe ${randomUUID()}`
  const link = (name: string | RegExp) => page.getByRole('link', { name })

  await test.step('compte et espace', async () => {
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
  })

  await test.step('connecteur : clé refusée, puis acceptée', async () => {
    await link('Connecteurs').click()
    await expect(heading(page, 'Connecteurs')).toBeFocused()
    await expectAccessible(page)
    await button(page, 'Ajouter un connecteur').click()
    await expect(page.getByLabel('Claude')).toBeFocused()
    await page.getByLabel('Nom du connecteur').fill('Claude boutique')
    await page.getByLabel('Clé d’API').fill('cle-refusee')
    await button(page, 'Continuer').click()
    await expect(page.getByText(/Anthropic refuse cette clé/)).toBeVisible()
    await expectAccessible(page)
    await page.getByLabel('Clé d’API').fill('sk-fleurs-essai-1234')
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Modèle')).toBeFocused()
    await expectAccessible(page)
    await button(page, 'Enregistrer').click()
    await expect(page.getByText('« Claude boutique » est connecté.')).toBeVisible()
    await expect(page.getByText(/Clé se terminant par 1234/)).toBeVisible()
    await button(page, 'Tester').click()
    await expect(page.getByText('« Claude boutique » fonctionne.')).toBeVisible()
    await expectAccessible(page)
  })

  await test.step('création au clavier', async () => {
    await page.getByRole('link', { name: 'Espaces de travail', exact: true }).click()
    await expect(page.getByText('Votre premier assistant')).toBeVisible()
    await expectAccessible(page)
    await button(page, 'Créer un assistant').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Nom de l’assistant')).toBeFocused()
    await page.keyboard.type('Devis de mariage')
    await page.getByLabel('Description').focus()
    await page.keyboard.type('Prépare les devis')
    await page.getByLabel('Connecteur (facultatif)').selectOption({ label: 'Claude boutique (Claude, Claude Essai)' })
    await expectAccessible(page)
    await page.getByLabel('Description').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Quand faut-il l’utiliser ?')).toBeFocused()
    for (let question = 1; question <= 6; question++) {
      await page.getByRole('group', { name: `Exemples pour la question ${question}` }).getByRole('button').first().focus()
      await page.keyboard.press('Enter')
    }
    await expectAccessible(page)
    await button(page, 'Continuer').focus()
    await page.keyboard.press('Enter')
    const mission = page.getByLabel('Mission de l’assistant')
    await expect(mission).toBeFocused()
    await expect(mission).toHaveValue(/Ce qu’il faut faire :\nPréparer un devis/)
    await expectAccessible(page)
    await button(page, 'Créer l’assistant').click()
    await expect(heading(page, 'Devis de mariage')).toBeFocused()
    await expect(page.getByText('L’assistant « Devis de mariage » est créé.')).toBeVisible()
    await page.getByText('Contexte reçu de « Clients »').click()
    await expect(page.getByText(/Une fleuriste/)).toBeVisible()
    await page.getByText('Ajouter à Claude').click()
    await expectAccessible(page)
  })

  await test.step('téléchargement', async () => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      button(page, 'Télécharger l’assistant').click(),
    ])
    expect(file.suggestedFilename()).toBe('devis-de-mariage.zip')
    expect((await readFile(await file.path())).includes('devis-de-mariage/SKILL.md')).toBe(true)
  })

  await test.step('envoi, puis renvoi après un changement', async () => {
    await expect(page.getByText('Jamais envoyé.')).toBeVisible()
    await button(page, 'Envoyer à l’IA').click()
    await expect(page.getByText(/^À jour, envoyé/)).toBeVisible()
    await button(page, 'Modifier l’assistant').click()
    await page.getByLabel('Description').fill('Prépare les devis de mariage')
    await button(page, 'Continuer').click()
    await button(page, 'Continuer').click()
    await button(page, 'Enregistrer').click()
    await expect(page.getByText('L’assistant est modifié.')).toBeVisible()
    await expect(page.getByText('À renvoyer')).toBeVisible()
    await expectAccessible(page)
    await button(page, 'Renvoyer à l’IA').click()
    await expect(page.getByText(/^À jour, envoyé/)).toBeVisible()
  })

  await test.step('lancement et résultat', async () => {
    await page.getByLabel('Votre demande').fill('Un devis pour 20 personnes')
    await page.getByLabel('Fichiers à joindre (facultatif)').setInputFiles({
      name: 'prix.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Roses 3 €'),
    })
    await button(page, 'Lancer l’assistant').click()
    await expect(page.getByText(/^Voici le résultat de devis-de-mariage-/)).toBeVisible({ timeout: 15_000 })
    await expectAccessible(page)
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      button(page, 'Télécharger résultat (1).txt').click(),
    ])
    expect(await readFile(await file.path(), 'utf8')).toContain('prix.txt: Roses 3 €')

    await page.getByLabel('Votre demande').fill('REFUS')
    await button(page, 'Lancer l’assistant').click()
    await expect(page.getByText(/Claude a refusé cette demande/)).toBeVisible({ timeout: 15_000 })
    await expectAccessible(page)

    await link('← Clients').click()
    await expect(page.getByText('1 assistant en scène')).toBeVisible()
    await expect(page.getByText('Terminé')).toBeVisible()
    await expectAccessible(page)
    await link(/^Devis de mariage Prépare/).click()
  })

  await test.step('suppression', async () => {
    await button(page, 'Supprimer l’assistant').click()
    await expect(page.getByText(/copies déjà envoyées/)).toBeFocused()
    await expectAccessible(page)
    await button(page, 'Supprimer définitivement').click()
    await expect(page.getByText('Votre premier assistant')).toBeVisible()
  })
})
