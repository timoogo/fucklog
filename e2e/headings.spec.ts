import { expect, test, type Page } from '@playwright/test'
import { privateRoutes, routes } from './routes'

/**
 * Headings whose longest word is wider than their box. The base style still breaks such a word as a last resort
 * (overflow-wrap), so the check turns it off while measuring: the font size alone must make the words fit.
 */
const cutHeadings = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('h1, h2, h3')]
  .filter(h => h.offsetParent !== null)
  .filter(h => {
    const previous = h.style.overflowWrap
    h.style.overflowWrap = 'normal'
    const overflows = h.scrollWidth > h.clientWidth
    h.style.overflowWrap = previous
    return overflows
  })
  .map(h => h.textContent?.trim()))

for (const width of [320, 360, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('no heading of the public pages cuts a word', async ({ page }) => {
      for (const route of routes) {
        await page.goto(route.path)
        expect(await cutHeadings(page), route.path).toEqual([])
      }
    })

    test('no heading of the private pages cuts a word', async ({ page }) => {
      await page.goto('/connexion')
      await page.getByLabel('Adresse e-mail').fill('admin@fucklog.local')
      await page.getByLabel('Mot de passe').fill('FuckLog-local-2026!')
      await page.getByRole('button', { name: 'SE CONNECTER' }).click()
      await expect(page).toHaveURL(/\/admin$/)
      for (const route of privateRoutes) {
        await page.goto(route.path)
        expect(await cutHeadings(page), route.path).toEqual([])
      }
    })
  })
}
