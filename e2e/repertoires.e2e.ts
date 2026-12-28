import { expect, test, type Page } from '@playwright/test'
import { button, expectAccessible, startWithSpace } from './helpers.ts'

/**
 * La fenêtre de choix du navigateur ne se pilote pas : elle est remplacée par un dossier privé du
 * navigateur, un vrai dossier que l'on lit, écrit et retrouve comme celui d'un ordinateur.
 */
async function prepareFolder(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle('Mes clients', { create: true }),
    })
  })
  await page.reload()
  await page.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Mes clients', { create: true })
    const dupont = await root.getDirectoryHandle('Dupont', { create: true })
    await dupont.getDirectoryHandle('Archives', { create: true })
    await root.getDirectoryHandle('Privé', { create: true })
    const file = await (await root.getFileHandle('prix.txt', { create: true })).createWritable()
    await file.write('Roses 3 €')
    await file.close()
  })
}

/** Chemins de tout ce que contient le dossier, avec le texte des fichiers. */
const contentOf = (page: Page) =>
  page.evaluate(async () => {
    const found: Record<string, string> = {}
    async function read(directory: FileSystemDirectoryHandle, path: string) {
      for await (const entry of directory.values()) {
        const name = `${path}${entry.name}`
        if (entry.kind === 'directory') await read(entry, `${name}/`)
        else found[name] = await (await entry.getFile()).text()
      }
    }
    await read(await (await navigator.storage.getDirectory()).getDirectoryHandle('Mes clients'), '')
    return found
  })

test('un dossier de l’ordinateur, de l’association à la dissociation', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Firefox et Safari ne donnent pas accès aux dossiers.')
  await startWithSpace(page)
  await prepareFolder(page)
  const link = (name: string) => page.locator('.spaces').getByRole('link', { name, exact: true })

  await test.step('explication au survol, sans la perdre en la lisant', async () => {
    const tip = page.getByRole('tooltip')
    await expect(tip).toBeHidden()
    await button(page, 'Où restent vos fichiers ?').hover()
    await expect(tip).toContainText('Votre dossier reste sur cet ordinateur.')
    await expectAccessible(page)
    await tip.hover()
    await expect(tip).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tip).toBeHidden()
  })

  await test.step('association et reprise des sous-dossiers, au clavier', async () => {
    await expect(page.getByText(/Regissia ne lit pas vos fichiers/)).toBeVisible()
    await expectAccessible(page)
    await button(page, 'Associer un dossier').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Le dossier « Mes clients » est associé à cet espace.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Dossier' })).toBeFocused()
    await button(page, 'Sous-dossiers de Dupont').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('checkbox', { name: 'Archives' }).focus()
    await page.keyboard.press('Space')
    await expect(page.getByRole('checkbox', { name: 'Dupont' })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'Privé' })).not.toBeChecked()
    await expectAccessible(page)
    await button(page, 'Créer les sous-espaces').click()
    await expect(page.getByText('2 sous-espaces sont créés.')).toBeVisible()
    await expect(link('Privé')).toHaveCount(0)
    await expectAccessible(page)
  })

  await test.step('le dossier est retrouvé après un rechargement', async () => {
    await page.reload()
    await link('Archives').click()
    await expect(page.getByText('Mes clients / Dupont / Archives')).toBeVisible()
    await expectAccessible(page)
  })

  await test.step('un nouveau sous-espace crée son sous-dossier', async () => {
    await button(page, 'Actions sur Clients').click()
    await button(page, 'Créer un espace enfant').click()
    await page.getByLabel('Nom de l’espace').fill('Martin')
    await button(page, 'Continuer').click()
    await button(page, 'Continuer').click()
    await button(page, 'Créer l’espace').click()
    await expect(page.getByText('Mes clients / Martin')).toBeVisible()
  })

  await test.step('dissocier et supprimer laissent les fichiers', async () => {
    const before = await contentOf(page)
    expect(before).toEqual({ 'prix.txt': 'Roses 3 €' })
    await link('Clients').click()
    await button(page, 'Actions sur Clients').click()
    await button(page, 'Supprimer').click()
    await expect(page.getByText(/ses fichiers ne seront pas supprimés/)).toBeVisible()
    await button(page, 'Annuler').click()
    await button(page, 'Dissocier').click()
    await expect(page.getByText(/Il est toujours sur votre ordinateur/)).toBeVisible()
    expect(await contentOf(page)).toEqual(before)
  })
})

test('sans accès aux dossiers, l’espace explique quoi faire', async ({ page, browserName }) => {
  test.skip(browserName === 'chromium', 'Chrome donne accès aux dossiers.')
  await startWithSpace(page)
  await expect(page.getByText(/Sur ordinateur, Chrome et Edge le permettent/)).toBeVisible()
  await expect(button(page, 'Associer un dossier')).toHaveCount(0)
  await expectAccessible(page)
})
