import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, email: string, password: string) {
  await page.goto('/connexion')
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe').fill(password)
  await page.getByRole('button', { name: 'SE CONNECTER' }).click()
}
const post = (page: Page) => page.waitForResponse(r => r.request().method() === 'POST')

test('parcours complet : inscription, dossier, preuves, soumission, modération, publication et partage', async ({ page, browser }) => {
  const stamp = Date.now(), email = `test-${stamp}@example.test`, password = 'password-test-local', title = `Incident test ${stamp}`
  const privateNote = `Note privée ${stamp}`

  // 1-2. Inscription puis connexion
  await page.goto('/inscription')
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel(/Mot de passe/).fill(password)
  await page.getByRole('button', { name: 'CRÉER MON COMPTE' }).click()
  await expect(page).toHaveURL(/\/connexion\?inscription=1/)
  await login(page, email, password)
  await expect(page).toHaveURL(/\/mes-dossiers$/)

  // 3. Dossier : brouillon incomplet, puis complété
  await page.getByRole('button', { name: 'CRÉER UN DOSSIER' }).click()
  await page.getByLabel('Titre').fill(title)
  await Promise.all([post(page), page.getByRole('button', { name: 'ENREGISTRER', exact: true }).click()])
  await expect(page.locator('.local-notice[role=status]')).toHaveText('Dossier enregistré.')
  await page.getByRole('button', { name: 'SOUMETTRE À LA MODÉRATION' }).click()
  await expect(page.locator('.local-notice[role=alert]')).toContainText('la description, l’organisme, la catégorie, la date')

  await page.getByLabel('Description', { exact: true }).fill('Récit fictif destiné aux tests.\n\nSecond paragraphe fictif.')
  await page.getByLabel('Organisme', { exact: true }).fill('Organisme de test')
  await page.getByLabel('Catégorie').fill('Service public')
  await page.getByLabel('Date de l’incident').fill('2026-01-02')
  await page.getByLabel('Ville').fill('Paris')
  await page.getByLabel('Latitude').fill('48.8566')
  await page.getByLabel('Longitude').fill('2.3522')
  await Promise.all([post(page), page.getByRole('button', { name: 'ENREGISTRER', exact: true }).click()])
  await expect(page.getByLabel('Titre')).toHaveValue(title)

  // 4. Preuves : un faux PNG est refusé, un texte est accepté et reste privé
  await page.locator('input[type=file]').setInputFiles({ name: 'faux.png', mimeType: 'image/png', buffer: Buffer.from('<svg onload=alert(1)>') })
  await Promise.all([post(page), page.getByRole('button', { name: 'AJOUTER LA PREUVE' }).click()])
  await expect(page.locator('.local-notice[role=alert]')).toContainText('Fichier refusé')
  await page.locator('input[type=file]').setInputFiles({ name: 'preuve.txt', mimeType: 'text/plain', buffer: Buffer.from('pièce privée') })
  await Promise.all([post(page), page.getByRole('button', { name: 'AJOUTER LA PREUVE' }).click()])
  const link = page.getByRole('link', { name: 'preuve.txt' })
  await expect(link).toBeVisible()
  const href = await link.getAttribute('href')
  if (!href) throw new Error('Lien de preuve absent')
  const anonymous = await browser.newContext()
  expect((await anonymous.request.get(new URL(href, page.url()).toString())).status()).toBe(401)
  await anonymous.close()

  // Chronologie : démarche et réponse de l'organisme
  for (const [date, kind, text] of [['2026-01-05', 'Démarche ou réclamation', privateNote], ['2026-01-20', 'Réponse de l’organisme', 'Réponse fictive']] as const) {
    await page.getByLabel('Date de l’événement').fill(date)
    await page.getByLabel('Type').selectOption({ label: kind })
    await page.getByLabel('Description de l’événement').fill(text)
    await Promise.all([post(page), page.getByRole('button', { name: 'AJOUTER À LA CHRONOLOGIE' }).click()])
    await expect(page.getByText(text)).toBeVisible()
  }

  // 5. Soumission : le dossier n'est plus modifiable
  await page.getByRole('button', { name: 'SOUMETTRE À LA MODÉRATION' }).click()
  await expect(page.locator('.local-notice[role=status]')).toContainText('Dossier soumis')
  await expect(page.getByLabel('Titre')).toBeDisabled()
  await page.getByRole('button', { name: 'SE DÉCONNECTER' }).click()
  await expect(page).toHaveURL(/\/$/)

  // Rien n'est public avant la modération
  await page.goto('/dossiers')
  await expect(page.getByText(title)).toHaveCount(0)

  // 6-7. Administration : examen des preuves, puis approbation
  await login(page, 'admin@fucklog.local', 'FuckLog-local-2026!')
  await expect(page).toHaveURL(/\/admin$/)
  await page.getByRole('link', { name: `Examiner : ${title}` }).click()
  const evidence = await page.request.get(new URL(href, page.url()).toString())
  expect(evidence.status()).toBe(200)
  expect(await evidence.text()).toBe('pièce privée')
  await page.getByRole('button', { name: 'APPROUVER ET PUBLIER' }).click()
  await expect(page).toHaveURL(/\/admin\?decision=1/)
  await expect(page.getByRole('link', { name: `Examiner : ${title}` })).toHaveCount(0)
  await expect(page.getByRole('link', { name: `Modifier ou retirer : ${title}` })).toBeVisible()

  // 8. Observatoire, statistiques et carte
  for (const route of ['/dossiers', '/data', '/map']) {
    await page.goto(route)
    await expect(page.getByText(title).first()).toBeVisible()
  }
  await page.goto(`/dossiers?statut=${encodeURIComponent('Réponse reçue')}&q=${stamp}`)
  await expect(page.getByText(title).first()).toBeVisible()

  // Page publique : ni pièce, ni description privée, ni adresse du contributeur
  await page.goto('/dossiers')
  await page.getByRole('link', { name: new RegExp(title) }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title)
  await expect(page.getByText('Second paragraphe fictif.')).toBeVisible()
  await expect(page.getByText(/Réponse de l’organisme/)).toBeVisible()
  for (const secret of [privateNote, 'preuve.txt', email]) await expect(page.getByText(secret)).toHaveCount(0)

  // 9. Message X préparé
  await expect(page.getByRole('textbox', { name: 'Message pour X' })).toHaveValue(`Dossier de test sur FuckLog — Organisme de test : ${title}`)
  await expect(page.getByRole('button', { name: 'Partager sur X' })).toBeEnabled()
})

test('les espaces privés sont protégés', async ({ page }) => {
  await page.goto('/mes-dossiers')
  await expect(page).toHaveURL(/\/connexion$/)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/connexion$/)

  await login(page, 'test@fucklog.local', 'FuckLog-test-2026!')
  await expect(page).toHaveURL(/\/mes-dossiers$/)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/mes-dossiers$/)
  // Le dossier 1 du jeu de test appartient à un autre compte : il est introuvable.
  const response = await page.goto('/mes-dossiers/1')
  expect(response?.status()).toBe(404)
})
