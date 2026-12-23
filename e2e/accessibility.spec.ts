import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { privateRoutes, routes } from './routes'

// Automated checks catch only part of WCAG 2.2 AA: they complement, never replace, manual audits.
const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']

for (const route of routes) {
  test(`${route.name} has no detectable WCAG 2.2 AA violation`, async ({ page }) => {
    await page.goto(route.path)
    await expect(page.locator('h1')).toBeVisible()

    const { violations } = await new AxeBuilder({ page }).withTags(wcagTags).analyze()

    const report = violations.map(v => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map(n => `  - ${n.target.join(' ')}`).join('\n')}`)
    expect(report, report.join('\n\n')).toEqual([])
  })
}

test('private pages and the dossier editor have no detectable WCAG 2.2 AA violation', async ({ page }) => {
  await page.goto('/connexion')
  await page.getByLabel('Adresse e-mail').fill('admin@fucklog.local')
  await page.getByLabel('Mot de passe').fill('FuckLog-local-2026!')
  await page.getByRole('button', { name: 'SE CONNECTER' }).click()
  await expect(page).toHaveURL(/\/admin$/)
  await page.getByRole('link', { name: 'MES DOSSIERS' }).click()
  await page.getByRole('button', { name: 'CRÉER UN DOSSIER' }).click()
  await expect(page).toHaveURL(/\/mes-dossiers\/\d+$/)
  const editor = page.url()

  for (const path of [...privateRoutes.map(r => r.path), editor]) {
    await page.goto(path)
    await expect(page.locator('h1')).toHaveCount(1)
    const { violations } = await new AxeBuilder({ page }).withTags(wcagTags).analyze()
    const report = violations.map(v => `${path} ${v.id} (${v.impact}): ${v.help}\n${v.nodes.map(n => `  - ${n.target.join(' ')}`).join('\n')}`)
    expect(report, report.join('\n\n')).toEqual([])
  }
})
