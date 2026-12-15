import { expect, test, type Page } from '@playwright/test'

/** Compte de test local du README, et un nouveau brouillon de déclaration. */
async function newDeclaration(page: Page) {
  await page.goto('/connexion')
  await page.getByLabel('Adresse e-mail').fill('test@fucklog.local')
  await page.getByLabel('Mot de passe').fill('FuckLog-test-2026!')
  await page.getByRole('button', { name: 'SE CONNECTER' }).click()
  await expect(page).toHaveURL(/\/mes-dossiers$/)
  await page.getByRole('button', { name: 'CRÉER UN DOSSIER' }).click()
  await expect(page).toHaveURL(/\/mes-dossiers\/\d+$/)
  return page.url()
}
const stepNav = (page: Page) => page.getByRole('navigation', { name: 'Étapes de la déclaration' })
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f0005000201a2dd3ee50000000049454e44ae426082', 'hex')

test('a failed save keeps the typing, and a reload offers it back', async ({ page }) => {
  const caseUrl = await newDeclaration(page)
  await stepNav(page).getByRole('button', { name: /Récit/ }).click()
  // Server actions are POSTs to the page carrying a Next-Action header: make them fail as if offline.
  await page.context().route(caseUrl + '**', route => route.request().method() === 'POST' && route.request().headers()['next-action'] ? route.abort('internetdisconnected') : route.continue())
  await page.getByLabel(/^Titre/).fill('Titre écrit hors ligne')
  await stepNav(page).getByRole('button', { name: /Incident/ }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Votre brouillon n’a pas pu être enregistré.' })).toBeVisible()
  await expect(page.getByText('Échec de l’enregistrement')).toBeVisible()

  // Still offline while the page closes (its last-chance save fails too), back online once reloaded.
  page.on('dialog', dialog => void dialog.accept())
  await page.goto(caseUrl + '?etape=recit')
  await expect(page.getByLabel(/^Titre/)).toHaveValue('')
  await page.context().unroute(caseUrl + '**')
  await page.getByRole('button', { name: 'Restaurer mes modifications' }).click()
  await expect(page.getByLabel(/^Titre/)).toHaveValue('Titre écrit hors ligne')
  await expect(page.getByText(/Brouillon enregistré à/)).toBeVisible({ timeout: 10_000 })
  await page.reload()
  await expect(page.getByLabel(/^Titre/)).toHaveValue('Titre écrit hors ligne')
  await expect(page.getByRole('button', { name: 'Restaurer mes modifications' })).toHaveCount(0)
})

test('a digital location asks for a service, not a place on the map', async ({ page }) => {
  await newDeclaration(page)
  await stepNav(page).getByRole('button', { name: /Incident/ }).click()
  await page.getByLabel('Service numérique').check()
  await page.getByLabel(/Nom du site, de l’application ou du service/).fill('Appli Mobilité')
  await page.getByLabel(/Adresse web/).fill('pas une adresse')
  await page.getByLabel(/Adresse web/).blur()
  await expect(page.getByLabel(/Adresse web/)).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByLabel('Latitude')).toHaveCount(0)
  await stepNav(page).getByRole('button', { name: /Validation/ }).click()
  await expect(page.getByText(/Service numérique · Appli Mobilité/)).toBeVisible()
})

test('an anonymised version keeps the original private, on the server too', async ({ page, browser }) => {
  await newDeclaration(page)
  await stepNav(page).getByRole('button', { name: /Preuves/ }).click()
  await expect(page.getByText('Aucun justificatif pour l’instant.')).toBeVisible()
  await page.getByLabel('Choisir des fichiers').setInputFiles({ name: 'original.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByLabel('Visibilité de « original.png »')).toHaveValue('private')
  await page.getByLabel('Ajouter une version anonymisée').setInputFiles({ name: 'floute.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByText('Version anonymisée de « original.png »')).toBeVisible()
  await expect(page.getByLabel('Visibilité de « original.png »')).toBeDisabled()
  await page.getByLabel('Visibilité de « floute.png »').selectOption('public')
  await expect(page.getByLabel('Visibilité de « floute.png »')).toHaveValue('public')

  // Nothing is reachable anonymously while the dossier is not published, publishable or not.
  const anonymous = await browser.newContext()
  for (const link of await page.getByRole('link', { name: 'Télécharger' }).all()) {
    const href = await link.getAttribute('href')
    expect((await anonymous.request.get(new URL(href ?? '', page.url()).toString())).status()).toBe(401)
  }
  await anonymous.close()

  await page.getByRole('button', { name: 'Supprimer original.png' }).click()
  await page.getByRole('button', { name: 'Oui, supprimer' }).click()
  await expect(page.getByText('Aucun justificatif pour l’instant.')).toBeVisible()
})

test('the stepper works with the keyboard alone', async ({ page }) => {
  await newDeclaration(page)
  const incident = stepNav(page).getByRole('button', { name: /Incident/ })
  await incident.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 2, name: 'Incident' })).toBeFocused()
  await expect(incident).toHaveAttribute('aria-current', 'step')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Catégorie principale')).toBeFocused()
})

test('the declaration fits a phone screen without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await newDeclaration(page)
  for (const step of ['Organisme', 'Incident', 'Récit', 'Preuves', 'Validation']) {
    await stepNav(page).getByRole('button', { name: new RegExp(step) }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), step).toBeLessThanOrEqual(0)
  }
})
