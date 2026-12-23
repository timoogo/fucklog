import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, email: string, password: string) {
  await page.goto('/connexion')
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe').fill(password)
  await page.getByRole('button', { name: 'SE CONNECTER' }).click()
  await expect(page).not.toHaveURL(/\/connexion/)
}

test('administrators verify, merge and reject organisations without losing dossiers', async ({ page, browser }) => {
  const stamp = Date.now(), proposal = `Proposition ${stamp}`, target = `Cible ${stamp}`

  // A contributor proposes an unknown organisation and goes on.
  const contributor = await browser.newContext()
  const own = await contributor.newPage()
  await login(own, 'test@fucklog.local', 'FuckLog-test-2026!')
  await own.getByRole('button', { name: 'CRÉER UN DOSSIER' }).click()
  await expect(own).toHaveURL(/\/mes-dossiers\/\d+$/)
  const caseUrl = own.url()
  await own.getByLabel(/Rechercher l’organisme concerné/).fill(proposal)
  await own.getByRole('button', { name: 'Créer un organisme provisoire et continuer' }).click()
  await expect(own.getByText(/Organisme provisoire, en attente de vérification/)).toBeVisible()

  // The administrator creates the right entry, merges the proposal into it, then rejects it.
  await login(page, 'admin@fucklog.local', 'FuckLog-local-2026!')
  await page.goto('/admin/organismes')
  await expect(page.getByRole('link', { name: proposal })).toBeVisible()
  const create = page.locator('form').filter({ has: page.getByRole('button', { name: 'CRÉER L’ORGANISME' }) })
  await create.getByLabel('Nom').fill(target)
  await create.getByLabel(/Alias/).fill(`Sigle ${stamp}`)
  await create.getByRole('button', { name: 'CRÉER L’ORGANISME' }).click()
  await expect(page.getByRole('status')).toHaveText(`« ${target} » créé.`)

  const card = page.locator('section').filter({ has: page.getByRole('heading', { level: 3, name: proposal }) })
  await card.getByText(`Fusionner ${proposal} dans un autre organisme`).click()
  await card.getByLabel('Organisme conservé').selectOption({ label: `${target} (validé)` })
  await card.getByRole('button', { name: 'FUSIONNER' }).click()
  await expect(page.getByRole('status')).toHaveText(`« ${proposal} » fusionné dans « ${target} ».`)
  await expect(page.getByRole('heading', { level: 3, name: proposal })).toHaveCount(0)
  const merged = page.locator('section').filter({ has: page.getByRole('heading', { level: 3, name: target }) })
  await expect(merged).toContainText('1 dossier')

  await merged.getByRole('button', { name: `Rejeter ${target}` }).click()
  await expect(page.getByRole('status')).toContainText('Ses dossiers sont conservés.')

  // The dossier is kept, linked to the merged entry, and its contributor is asked to choose another organisation.
  await own.goto(caseUrl)
  await expect(own.getByRole('heading', { level: 3, name: target })).toBeVisible()
  await expect(own.getByText('Cet organisme a été rejeté par l’administration.')).toBeVisible()
  await contributor.close()
})

test('the X search never blocks administration when X is not configured', async ({ page }) => {
  await login(page, 'admin@fucklog.local', 'FuckLog-local-2026!')
  await page.goto('/admin/organismes')
  await page.getByLabel('Nom ou identifiant').fill('Régie')
  await page.getByRole('button', { name: 'RECHERCHER SUR X' }).click()
  await expect(page.getByRole('status')).toContainText('La recherche sur X est indisponible')
  await expect(page.getByRole('link', { name: /Chercher « Régie » sur x.com/ })).toHaveAttribute('href', /x\.com\/search/)
})
