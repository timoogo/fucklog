import { expect, test } from '@playwright/test'
import { routes } from './routes'

for (const route of routes) {
  test(`${route.name} renders with a single main heading`, async ({ page }) => {
    const response = await page.goto(route.path)
    expect(response?.status()).toBe('status' in route ? route.status : 200)
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
    await expect(page.locator('h1')).toHaveCount(1)
  })
}

test('main navigation leads to each observatory view', async ({ page }) => {
  await page.goto('/dossiers')
  const nav = page.getByRole('navigation', { name: 'Navigation principale' })
  for (const [label, path] of [['Data', '/data'], ['Carte', '/map'], ['Dossiers', '/dossiers']] as const) {
    await nav.getByRole('link', { name: new RegExp(`^${label}`) }).click()
    // Active filters (including the map's visible area, bbox) intentionally follow the user across views.
    await expect(page).toHaveURL(url => url.pathname === path)
    await expect(nav.getByRole('link', { name: new RegExp(`^${label}`) })).toHaveAttribute('aria-current', 'page')
  }
})

test('filters are kept in the URL across views', async ({ page }) => {
  await page.goto('/dossiers')
  await page.getByLabel('RECHERCHE').fill('remboursement')
  await page.getByRole('button', { name: 'APPLIQUER ↗' }).click()
  // A GET form submits every field, including empty ones.
  await expect(page).toHaveURL(/\/dossiers\?q=remboursement&/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: /^Data/ }).click()
  await expect(page).toHaveURL(/\/data\?q=remboursement$/)
  await expect(page.getByLabel('RECHERCHE')).toHaveValue('remboursement')
})

test('a dossier opens from the list', async ({ page }) => {
  await page.goto('/dossiers')
  await page.getByRole('link', { name: /Un remboursement promis, puis le grand silence/ }).first().click()
  await expect(page).toHaveURL('/dossiers/1-un-remboursement-promis-puis-le-grand-silence')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Un remboursement promis, puis le grand silence')
})
