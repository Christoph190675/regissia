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
  '/invitation#token=essai',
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

test('un compte, de sa création à sa suppression', async ({ page, browser }) => {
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
    await expect(page).toHaveURL('/connexion')
    await expect(heading(page, 'Se connecter')).toBeVisible()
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

  let organizationId = ''
  await test.step('espaces de travail', async () => {
    await page.getByRole('link', { name: 'Espaces de travail' }).click()
    await expect(heading(page, 'Espaces de travail')).toBeFocused()
    await expect(page.getByLabel('Organisation affichée')).toHaveCount(0)
    organizationId = (await (await page.request.get('/api/workspaces')).json()).organization.id

    const link = (name: string) => page.locator('.spaces').getByRole('link', { name, exact: true })
    const choose = async (space: string, action: string) => {
      await button(page, `Actions sur ${space}`).click()
      const menu = page.getByRole('group', { name: `Actions sur ${space}` })
      await menu.getByRole('button', { name: action, exact: true }).click()
    }
    await expect(page.getByRole('heading', { name: 'Aucun espace de travail' })).toBeVisible()
    await expectAccessible(page)

    await button(page, '+ Ajouter un espace').click()
    await expect(page.getByLabel('Nom de l’espace')).toBeFocused()
    await expectAccessible(page)
    await page.keyboard.type('Clients')
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Qui êtes-vous et que faites-vous ?')).toBeFocused()
    await button(page, 'Continuer').click()
    await expect(page.getByText('Répondez à cette question pour continuer.')).toHaveCount(3)
    await expect(page.getByLabel('Qui êtes-vous et que faites-vous ?')).toBeFocused()
    await expectAccessible(page)
    await page.keyboard.type('Une fleuriste')
    await page.getByLabel('Pour qui travaillez-vous ?').fill('Des mariés')
    await button(page, 'Répondre vite et poliment').click()
    await button(page, 'Continuer').click()
    const instructions = page.getByLabel('Instructions pour vos assistants')
    await expect(instructions).toBeFocused()
    await expect(instructions).toHaveValue(/Une fleuriste\n\n.*\nDes mariés\n\n.*\nRépondre vite et poliment$/)
    await instructions.fill('Je suis fleuriste.')
    await expectAccessible(page)
    await button(page, 'Créer l’espace').click()
    await expect(page.getByText('L’espace « Clients » est créé.')).toBeVisible()
    await expect(link('Clients')).toBeFocused()
    // Le texte validé est retrouvé à l'identique après un rechargement.
    await page.reload()
    await page.getByText('Lire les instructions').click()
    await expect(page.getByText('Je suis fleuriste.')).toBeVisible()
    await expectAccessible(page)

    await button(page, 'Actions sur Clients').click()
    await expect(button(page, 'Créer un espace enfant')).toBeFocused()
    await expect(button(page, 'Créer un assistant')).toBeDisabled()
    await expectAccessible(page)
    await page.keyboard.press('Escape')
    await expect(button(page, 'Actions sur Clients')).toBeFocused()
    await expect(button(page, 'Créer un espace enfant')).toHaveCount(0)
    await choose('Clients', 'Créer un espace enfant')
    await page.getByLabel('Nom de l’espace').fill('Dupont')
    await page.getByLabel('Description (facultatif)').fill('Le mariage de juin')
    // Les icônes et les couleurs se choisissent aussi au clavier.
    await page.getByLabel('Prune').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByLabel('Framboise')).toBeChecked()
    await button(page, 'Continuer').click()
    await expect(page.getByText('Hérité de « Clients »')).toHaveCount(3)
    await page.getByLabel('Pour qui travaillez-vous ?').fill('Les Dupont')
    await expectAccessible(page)
    await button(page, 'Continuer').click()
    await expect(page.getByText(/elles peuvent se contredire/)).toBeFocused()
    await expect(instructions).toHaveValue(/Des mariés\nLes Dupont/)
    await expectAccessible(page)
    await button(page, 'Créer l’espace').click()
    await expect(link('Dupont')).toBeFocused()

    // Une réponse modifiée dans l'espace parent se retrouve dans le sous-espace.
    await link('Clients').click()
    await expect(page.locator('.space-card')).toHaveText(/Dupont.*Le mariage de juin/)
    await expectAccessible(page)
    await button(page, 'Modifier le contexte').click()
    await page.getByLabel('Pour qui travaillez-vous ?').fill('Des hôtels')
    await button(page, 'Continuer').click()
    await expect(page.getByText(/ont changé depuis vos corrections/)).toBeFocused()
    await expect(instructions).toHaveValue('Je suis fleuriste.')
    await expectAccessible(page)
    await button(page, 'Enregistrer').click()
    await expect(page.getByText('Le contexte de « Clients » est enregistré.')).toBeVisible()
    await link('Dupont').click()
    await page.getByText('Lire les instructions').click()
    await expect(page.getByText(/Des hôtels\s+Les Dupont/)).toBeVisible()
    await expectAccessible(page)
    await expect(page.getByRole('heading', { level: 2, name: 'Dupont' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Espaces parents' })).toBeVisible()
    await choose('Dupont', 'Modifier')
    await page.getByLabel('Nom de l’espace').fill('Durand')
    await page.getByLabel('Emplacement').selectOption('Aucun espace parent')
    await expectAccessible(page)
    await button(page, 'Enregistrer').click()
    await expect(page.getByText('L’espace « Durand » est modifié.')).toBeVisible()

    // Le navigateur garde l'espace ouvert, même après un rechargement.
    await page.reload()
    await expect(page.getByRole('heading', { level: 2, name: 'Durand' })).toBeVisible()
    await choose('Durand', 'Supprimer')
    await expect(page.getByText('Vous ne pourrez pas revenir en arrière')).toBeFocused()
    await expectAccessible(page)
    await button(page, 'Supprimer définitivement').click()
    await expect(page.getByText('L’espace « Durand » est supprimé.')).toBeVisible()
    await expect(link('Durand')).toHaveCount(0)
    await expect(link('Clients')).toBeVisible()
  })

  await test.step('ajout d’un compte à son organisation', async () => {
    const invited = `e2e-${randomUUID()}@example.com`
    await page.getByRole('link', { name: 'Comptes' }).click()
    await page.getByLabel('E-mail de la personne').fill(invited)
    await button(page, 'Envoyer le lien').click()
    await expect(page.getByText(`Un e-mail vient de partir vers ${invited}.`)).toBeVisible()
    await expectAccessible(page)

    const guest = await (await browser.newContext()).newPage()
    await guest.goto(await linkFor(invited, 'Activez votre compte Regissia'))
    await expect(guest.getByText('Fleurs de Camille')).toBeVisible()
    await expectAccessible(guest)
    await guest.getByLabel('Prénom').fill('Léa')
    await guest.getByLabel('Mot de passe', { exact: true }).fill(password)
    await guest.getByRole('checkbox').check()
    await button(guest, 'Activer mon compte').click()
    await guest.getByRole('link', { name: 'Se connecter' }).click()
    await guest.getByLabel('E-mail').fill(invited)
    await guest.getByLabel('Mot de passe', { exact: true }).fill(password)
    await button(guest, 'Se connecter').click()
    await expect(heading(guest, 'Bonjour Léa')).toBeVisible()
    await expect(guest.getByText(/Un administrateur doit encore/)).toBeVisible()
    await expect(guest.getByRole('link', { name: 'Comptes' })).toHaveCount(0)
    await guest.context().close()

    await page.reload()
    await page.locator('summary').filter({ hasText: invited }).click()
    const assistants = page.locator('details[open]').getByRole('group', { name: 'Assistants' })
    await expect(page.locator('details[open]').getByText('Sans droits')).toBeVisible()
    await button(page, 'Tout cocher : Assistants').click()
    await assistants.getByLabel('Supprimer').uncheck()
    await expectAccessible(page)
    await button(page, 'Enregistrer les droits').click()
    await expect(page.getByText('Les droits sont enregistrés.')).toBeVisible()
    await page.reload()
    await page.locator('summary').filter({ hasText: invited }).click()
    await expect(assistants.getByLabel('Supprimer')).not.toBeChecked()
    await expect(assistants.getByLabel('Créer')).toBeChecked()

    // Le seul ADMIN ne peut partir tant que l'organisation a un autre membre : on en nomme un.
    await page.locator('details[open]').getByLabel('Administrateur').check()
    await button(page, 'Enregistrer les droits').click()
    await expect(page.getByText('Les droits sont enregistrés.')).toBeVisible()
  })

  await test.step('rôles, une fois SUPER_ADMIN', async () => {
    await expect(button(page, 'Se déconnecter')).toBeVisible()
    expect(await (await page.request.get('/api/accounts')).json()).toMatchObject({ canInvite: true, invitations: [] })
    try {
      execSync(`npm run super-admin -- ${address}`, { cwd: '..', stdio: 'pipe' })
    } catch (error) {
      // Sur un PC, « Regissia » est souvent déjà prise par votre compte : étape sautée.
      if (!process.env.CI && String(error).includes('déjà son compte')) return
      throw error
    }
    await page.goto('/')
    await page.getByRole('link', { name: 'Comptes' }).click()
    await expect(heading(page, 'Comptes utilisateurs')).toBeFocused()
    await page.getByLabel('Nom ou e-mail').fill(address)
    await button(page, 'Rechercher').click()
    await expect(page.locator('details')).toHaveCount(1)
    await page.locator('summary').click()
    await expect(page.getByLabel('Administrateur')).toBeChecked()
    await expect(page.getByText(/super.?admin/i)).toHaveCount(0)
    await expect(page.locator('summary').getByText('Organisation : Regissia')).toBeVisible()
    await expectAccessible(page)

    // Le sélecteur ouvre l'ancienne organisation, et le choix résiste à un rechargement.
    await page.getByLabel('Organisation affichée').selectOption(organizationId)
    await expect(page.getByText('Aucun compte trouvé.')).toBeVisible()
    await page.getByRole('link', { name: 'Espaces de travail' }).click()
    await expect(page.getByText(`Id : ${organizationId}`)).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { level: 2, name: 'Clients' })).toBeVisible()
    await expectAccessible(page)
  })

  await test.step('suppression du compte', async () => {
    await page.getByRole('link', { name: 'Mon compte' }).click()
    await expect(page.getByRole('heading', { name: 'Mes droits' })).toBeVisible()
    await expect(page.getByText('Tous les droits dans votre organisation')).toBeVisible()
    await expect(page.getByText(/super.?admin/i)).toHaveCount(0)
    await button(page, 'Je veux supprimer mon compte').click()
    await expectAccessible(page)
    await page.getByLabel('Mot de passe pour confirmer', { exact: true }).fill(newPassword)
    await button(page, 'Supprimer définitivement').click()
    await expect(heading(page, 'Se connecter')).toBeVisible()
  })
})
