import AxeBuilder from '@axe-core/playwright'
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

  // 3. Déclaration en étapes : organisme inconnu, créé provisoire (X n'est pas configuré en test et ne bloque pas)
  await page.getByRole('button', { name: 'CRÉER UN DOSSIER' }).click()
  await expect(page).toHaveURL(/\/mes-dossiers\/\d+$/)
  const caseUrl = page.url()
  await page.getByLabel(/Rechercher l’organisme concerné/).fill('Organisme de test')
  await expect(page.getByText('Aucun organisme connu ne correspond.')).toBeVisible()
  await page.getByRole('button', { name: /sur X/ }).click()
  await expect(page.getByText('La recherche sur X est indisponible pour le moment.')).toBeVisible()
  await page.getByRole('button', { name: 'Créer un organisme provisoire et continuer' }).click()
  await expect(page.getByText(/Organisme provisoire, en attente de vérification/)).toBeVisible()

  await page.getByRole('button', { name: 'Incident', exact: true }).click() // bouton « suivant » de l'étape
  await expect(page.getByRole('heading', { level: 2, name: 'Incident' })).toBeFocused()
  await page.getByLabel('Catégorie principale').selectOption({ index: 1 })
  await page.getByLabel('Perte de temps').check()
  await page.getByLabel('Date de l’incident').fill('2026-01-02')
  await page.getByLabel('Lieu physique').check()
  await page.getByLabel(/^Ville/).fill('Paris')
  await page.getByLabel('Latitude').fill('48.8566')
  await page.getByLabel('Longitude').fill('2.3522')

  await page.getByRole('navigation', { name: 'Étapes de la déclaration' }).getByRole('button', { name: /Récit/ }).click()
  await page.getByLabel(/^Titre/).fill(title)
  await page.getByLabel(/^Description des faits/).fill('Récit fictif destiné aux tests.\n\nSecond paragraphe fictif.')
  await page.getByLabel('Nouveau mot-clé').fill('guichet')
  await page.getByLabel('Nouveau mot-clé').press('Enter')
  await expect(page.getByText(/Brouillon enregistré à/)).toBeVisible()

  // Reprise : après rechargement, le brouillon et l'étape sont conservés
  await page.reload()
  await expect(page.getByRole('heading', { level: 2, name: 'Récit' })).toBeVisible()
  await expect(page.getByLabel(/^Titre/)).toHaveValue(title)

  // 4. Preuves : un faux PNG est refusé, un texte est accepté et reste privé
  await page.getByRole('navigation', { name: 'Étapes de la déclaration' }).getByRole('button', { name: /Preuves/ }).click()
  await page.getByLabel('Choisir des fichiers').setInputFiles({ name: 'faux.png', mimeType: 'image/png', buffer: Buffer.from('<svg onload=alert(1)>') })
  await expect(page.getByRole('alert').filter({ hasText: 'Fichier refusé' })).toBeVisible()
  await page.getByRole('button', { name: 'Abandonner l’envoi de faux.png' }).click()
  await page.getByLabel('Choisir des fichiers').setInputFiles({ name: 'preuve.txt', mimeType: 'text/plain', buffer: Buffer.from('pièce privée') })
  await expect(page.getByLabel('Visibilité de « preuve.txt »')).toHaveValue('private')
  const href = await page.getByRole('link', { name: 'Télécharger' }).getAttribute('href')
  if (!href) throw new Error('Lien de preuve absent')
  const anonymous = await browser.newContext()
  expect((await anonymous.request.get(new URL(href, page.url()).toString())).status()).toBe(401)
  await anonymous.close()

  // 5. Validation : le dossier est constitué en privé, sans publication
  await page.getByRole('navigation', { name: 'Étapes de la déclaration' }).getByRole('button', { name: /Validation/ }).click()
  await expect(page.getByRole('heading', { level: 3, name: 'Organisme' })).toBeVisible()
  await page.getByRole('button', { name: 'Finaliser le dossier' }).click()
  await expect(page.getByText('Votre dossier est constitué.')).toBeVisible()
  await page.goto('/dossiers')
  await expect(page.getByText(title)).toHaveCount(0)
  await page.goto(caseUrl)
  await expect(page.getByText('Statut :')).toContainText('Dossier privé')

  // Chronologie : démarche et réponse de l'organisme
  for (const [date, kind, text] of [['2026-01-05', 'Démarche ou réclamation', privateNote], ['2026-01-20', 'Réponse de l’organisme', 'Réponse fictive']] as const) {
    await page.getByLabel('Date de l’événement').fill(date)
    await page.getByLabel('Type').selectOption({ label: kind })
    await page.getByLabel('Description de l’événement').fill(text)
    await Promise.all([post(page), page.getByRole('button', { name: 'AJOUTER À LA CHRONOLOGIE' }).click()])
    await expect(page.getByText(text)).toBeVisible()
  }

  // Soumission, sur demande explicite : le dossier n'est plus modifiable
  await page.getByRole('button', { name: 'SOUMETTRE À LA MODÉRATION' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Dossier soumis' })).toContainText('Dossier soumis')
  await expect(page.getByRole('navigation', { name: 'Étapes de la déclaration' })).toHaveCount(0)
  await expect(page.getByText('Le dossier est en cours d’examen et n’est plus modifiable.')).toBeVisible()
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
  const preview = page.getByRole('region', { name: 'CE QUI SERA PUBLIÉ' })
  for (const text of [title, 'Organisme de test', 'Paris', '48,9 ; 2,4', 'Démarche ou réclamation']) await expect(preview).toContainText(text)
  for (const secret of [privateNote, 'preuve.txt', email, '48.8566']) await expect(preview).not.toContainText(secret)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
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
  // Mots-clés et conséquences servent de filtres et de ventilations
  await page.goto(`/dossiers?motcle=Guichet&consequence=${encodeURIComponent('Perte de temps')}&q=${stamp}`)
  await expect(page.getByText(title).first()).toBeVisible()
  await page.goto(`/data?q=${stamp}`)
  await expect(page.getByRole('heading', { name: 'Par mot-clé' })).toBeVisible()
  await expect(page.getByRole('link', { name: /guichet/ }).first()).toBeVisible()

  // Page publique : ni pièce, ni description privée, ni adresse du contributeur
  await page.goto('/dossiers')
  await page.getByRole('link', { name: new RegExp(title) }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(title)
  await expect(page.getByText('Second paragraphe fictif.')).toBeVisible()
  await expect(page.getByRole('link', { name: '#guichet' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Perte de temps' })).toBeVisible()
  await expect(page.getByText(/Réponse de l’organisme/)).toBeVisible()
  for (const secret of [privateNote, 'preuve.txt', email]) await expect(page.getByText(secret)).toHaveCount(0)

  // 9. Message X préparé
  await expect(page.getByRole('textbox', { name: 'Message pour X' })).toHaveValue(`Dossier de test sur FuckLog — Organisme de test : ${title}`)
  await expect(page.getByRole('button', { name: 'Partager sur X' })).toBeEnabled()

  // 10. Correction du titre par la modération : tout ce que le formulaire ne contient pas est conservé
  await page.goto(caseUrl)
  const incident = page.getByRole('region', { name: 'Incident' })
  await expect(incident).toContainText('2 janvier 2026')
  const before = await incident.innerText()
  await page.getByRole('region', { name: 'CORRECTION PAR LA MODÉRATION' }).getByLabel('Titre').fill(`${title} corrigé`)
  await page.getByRole('button', { name: 'ENREGISTRER' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Dossier enregistré.' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${title} corrigé`)
  expect(await incident.innerText()).toBe(before)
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
