import { expect, test, type Page } from '@playwright/test'
import { addCompetence, button, expectAccessible, goToTools, heading, startWithSpace } from './helpers.ts'

/** L'écran ne déborde pas, même sur un téléphone. */
const expectNoOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

const press = async (page: Page, name: string) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}

async function launch(page: Page, request: string) {
  await page.getByLabel('Votre demande').fill(request)
  await press(page, 'Lancer l’assistant')
}

test('activer un outil, relier son compte, consulter, refuser puis accepter une modification', async ({ page }) => {
  test.setTimeout(120_000)
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  const linking = page.getByRole('link', { name: /^Relier mon compte Notion/ })
  const approval = page.getByRole('region', { name: 'Votre accord est demandé' })

  await test.step('compte, espace et connecteur', async () => {
    await startWithSpace(page)
    await link('Connecteurs').click()
    await button(page, 'Ajouter un connecteur').click()
    await page.getByRole('radio', { name: 'Claude' }).check()
    await page.getByLabel('Nom du connecteur').fill('Boutique')
    await page.getByLabel('Clé d’API').fill('sk-fleurs-essai-1234')
    await button(page, 'Continuer').click()
    await expect(page.getByLabel('Modèle')).toBeFocused()
    await button(page, 'Enregistrer').click()
    await expect(page.getByText('« Boutique » est connecté.')).toBeVisible()
  })

  await test.step('l’ADMIN active Notion', async () => {
    await link('Outils').click()
    await expect(heading(page, 'Outils')).toBeFocused()
    await expect(page.getByText('Inactif')).toHaveCount(5)
    await expectAccessible(page)
    await expectNoOverflow(page)
    await press(page, 'Activer Notion')
    await expect(page.getByText('Voici ce que vous autorisez dans votre organisation :')).toBeFocused()
    await expectAccessible(page)
    await press(page, 'Activer Notion')
    await expect(page.getByText(/^Notion est actif/)).toBeVisible()
  })

  await test.step('un assistant reçoit Notion, d’abord en consultation', async () => {
    await link('Espaces de travail').click()
    await button(page, 'Créer un assistant').click()
    await page.getByLabel('Nom de l’assistant').fill('Accueil')
    await page.getByLabel('Description').fill('Répond aux clients')
    await page.getByLabel('Connecteur (facultatif)').selectOption({ label: 'Boutique (Claude, Claude Essai)' })
    await button(page, 'Continuer').click()
    await addCompetence(page, 'Répondre')
    await goToTools(page)
    await page.getByRole('checkbox', { name: /^Notion/ }).focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('radio', { name: 'Consulter seulement' })).toBeChecked()
    await expectAccessible(page)
    await expectNoOverflow(page)
    await press(page, 'Créer l’assistant')
    await expect(heading(page, 'Accueil')).toBeFocused()
    await button(page, 'Envoyer à l’IA').click()
    await expect(page.getByText(/^À jour, envoyé/)).toBeVisible()
  })

  await test.step('refuser, puis relier son compte, sans perdre sa demande', async () => {
    await page.getByLabel('Votre demande').fill('Ma demande en cours')
    await expect(page.getByText(/L’assistant travaillera sans Notion/)).toBeVisible()
    await expectAccessible(page)
    const [refused] = await Promise.all([page.waitForEvent('popup'), linking.click()])
    await refused.getByRole('link', { name: 'Refuser' }).click()
    await expect(heading(refused, 'Votre compte n’est pas relié')).toBeVisible()
    await expectAccessible(refused)
    await refused.close()
    await expect(linking).toBeVisible()

    const [tab] = await Promise.all([page.waitForEvent('popup'), linking.click()])
    await tab.getByRole('link', { name: 'Autoriser' }).click()
    await expect(heading(tab, 'Votre compte est relié')).toBeVisible()
    expect(new URL(tab.url()).search).toBe('')
    await expectAccessible(tab)
    await tab.close()
    await expect(page.getByRole('checkbox', { name: /^Notion/ })).toBeChecked()
    await expect(page.getByLabel('Votre demande')).toHaveValue('Ma demande en cours')
  })

  await test.step('il consulte, et le résultat dit quoi', async () => {
    await launch(page, 'OUTIL notion notion-search {"query":"devis"}')
    const actions = page.getByRole('list', { name: 'Actions dans vos applications' })
    await expect(actions.getByText('Consulté')).toBeVisible({ timeout: 20_000 })
    await expectAccessible(page)
    await expectNoOverflow(page)
  })

  await test.step('le réglage passe à « modifier avec mon accord »', async () => {
    await press(page, 'Ajouter ou retirer des outils')
    await page.getByText('Lire ses actions').click()
    await expect(page.getByText('Modifie', { exact: true }).first()).toBeVisible()
    await page.getByRole('radio', { name: 'Consulter et modifier avec mon accord' }).check()
    await expectAccessible(page)
    await press(page, 'Enregistrer')
    await expect(page.getByText('À renvoyer')).toBeVisible()
    await button(page, 'Renvoyer à l’IA').click()
    await expect(page.getByText(/^À jour, envoyé/)).toBeVisible()
  })

  for (const [answer, shown] of [['Refuser', 'Refusé'], ['Accepter', 'Accepté et fait']] as const) {
    await test.step(`une modification proposée : ${answer}`, async () => {
      await launch(page, 'OUTIL notion notion-create-pages {"titre":"Devis de Léa"}')
      await expect(approval.getByText('Devis de Léa')).toBeVisible({ timeout: 20_000 })
      await expectAccessible(page)
      await expectNoOverflow(page)
      if (answer === 'Refuser') {
        await link('← Clients').click()
        await expect(page.getByText('Accord demandé')).toBeVisible()
        await expectAccessible(page)
        await page.getByRole('listitem').filter({ hasText: 'Accord demandé' }).getByRole('link').click()
      }
      await approval.getByRole('button', { name: answer }).focus()
      await page.keyboard.press('Enter')
      await expect(heading(page, 'Accueil')).toBeVisible()
      await expect(page.getByText(shown).first()).toBeVisible({ timeout: 20_000 })
      await expect(approval).toHaveCount(0)
      await expect(page.getByText('Terminé')).toHaveCount(answer === 'Refuser' ? 2 : 3, { timeout: 20_000 })
    })
  }

  await test.step('retirer son compte', async () => {
    await link('Mon compte').click()
    await expect(page.getByText('Relié', { exact: true })).toBeVisible()
    await expectAccessible(page)
    await press(page, 'Retirer le compte Notion')
    await press(page, 'Retirer ce compte')
    await expect(linking).toBeVisible()
    await expectAccessible(page)
  })
})
