import { expect, test, type Page } from '@playwright/test'
import { privateRoutes, routes } from './routes'

async function loginAsAdmin(page: Page) {
  await page.goto('/connexion')
  await page.getByLabel('Adresse e-mail').fill('admin@fucklog.local')
  await page.getByLabel('Mot de passe').fill('FuckLog-local-2026!')
  await page.getByRole('button', { name: 'SE CONNECTER' }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

/** Largeur qui dépasse la fenêtre : 0 si la page ne défile pas horizontalement. */
const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function expectOneFooterWithoutOverflow(page: Page, path: string) {
  await page.goto(path)
  const footer = page.getByRole('contentinfo')
  await expect(footer).toHaveCount(1)
  await expect(footer.getByText('UN TÉMOIGNAGE N’EST PAS UN FAIT VÉRIFIÉ.')).toBeVisible()
  await expect(footer.getByText('Observatoire citoyen indépendant.', { exact: true })).toBeVisible()
  await expect(footer.getByText('TOUT EST FICTIF DANS CETTE DÉMONSTRATION.')).toBeVisible()
  expect(await horizontalOverflow(page), `${path} défile horizontalement`).toBe(0)
}

for (const width of [320, 1280]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('every public page has the single shared footer and no horizontal scroll', async ({ page }) => {
      for (const route of routes) await expectOneFooterWithoutOverflow(page, route.path)
    })

    test('every private page has the single shared footer and no horizontal scroll', async ({ page }) => {
      await loginAsAdmin(page)
      for (const route of privateRoutes) await expectOneFooterWithoutOverflow(page, route.path)
    })
  })
}

test('the footer sits at the bottom of the window on a short page, without being fixed', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 })
  await page.goto('/connexion')
  const footer = page.getByRole('contentinfo')
  expect(await footer.evaluate(el => getComputedStyle(el).position)).toBe('static')
  const box = await footer.boundingBox()
  expect(box && Math.round(box.y + box.height)).toBe(1600)
})

test('the footer pattern scrolls, is hidden from assistive technologies and its link back to the top works', async ({ page }) => {
  await page.goto('/dossiers')
  const footer = page.getByRole('contentinfo')
  const pattern = footer.locator('[aria-hidden="true"]').filter({ hasText: 'fucklog' })
  await expect(pattern).toHaveCount(2)
  expect(await pattern.first().evaluate(el => el.getAnimations({ subtree: true }).length)).toBeGreaterThan(0)
  await footer.getByRole('link', { name: 'REMONTER ↑' }).click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('the footer pattern stays still', async ({ page }) => {
    await page.goto('/dossiers')
    const pattern = page.getByRole('contentinfo').locator('[aria-hidden="true"]').filter({ hasText: 'fucklog' })
    for (const row of await pattern.all()) expect(await row.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
  })
})
