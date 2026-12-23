import { expect, test, type Page } from '@playwright/test'
import { routes } from './routes'

/** Tabs through the page and returns the focus stops that have no visible focus indicator. */
async function focusStopsWithoutIndicator(page: Page, maxStops = 60) {
  const missing: string[] = []
  const seen = new Set<string>()
  for (let i = 0; i < maxStops; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const style = getComputedStyle(el)
      const visible = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none'
      const label = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`
      return { label, visible, id: `${label}@${el.getBoundingClientRect().top}` }
    })
    if (!stop || seen.has(stop.id)) break
    seen.add(stop.id)
    if (!stop.visible) missing.push(stop.label)
  }
  return { count: seen.size, missing }
}

for (const route of routes) {
  test(`${route.name}: every keyboard focus stop is visible`, async ({ page }) => {
    await page.goto(route.path)
    const { count, missing } = await focusStopsWithoutIndicator(page)
    expect(count).toBeGreaterThan(0)
    expect(missing, missing.join('\n')).toEqual([])
  })
}

test('map: dossiers can be explored without a mouse, and focus returns after closing the preview', async ({ page }) => {
  await page.goto('/map')
  const item = page.getByRole('complementary').getByRole('button').first()
  const title = (await item.locator('strong').textContent())!
  await item.focus()
  await page.keyboard.press('Enter')

  const close = page.getByRole('button', { name: 'Fermer l’aperçu' })
  await expect(close.locator('..')).toContainText(title)
  await close.focus()
  await page.keyboard.press('Enter')

  await expect(close).toHaveCount(0)
  await expect(item).toBeFocused()
})

test('map: the interactive map region has an accessible name', async ({ page }) => {
  await page.goto('/map')
  await expect(page.getByRole('region', { name: 'Carte interactive des dossiers fictifs' })).toBeAttached()
})

test('data: the chart has a keyboard-reachable textual alternative', async ({ page }) => {
  await page.goto('/data')
  const months = page.getByRole('link', { name: /^[^:]+ : \d+ ↗$/ })
  expect(await months.count()).toBeGreaterThan(0)
  await expect(months.first()).toHaveText(/\d+ ↗$/)
})

test('data: the table exposes its current sort order to assistive technologies', async ({ page }) => {
  await page.goto('/data')
  const header = (name: string) => page.getByRole('columnheader', { name })
  await expect(header('PUBLICATION ↕')).toHaveAttribute('aria-sort', 'descending')
  await expect(header('ORGANISATION ↕')).not.toHaveAttribute('aria-sort')

  await page.getByRole('button', { name: 'ORGANISATION ↕' }).press('Enter')
  await expect(header('ORGANISATION ↕')).toHaveAttribute('aria-sort', 'ascending')
  await expect(header('PUBLICATION ↕')).not.toHaveAttribute('aria-sort')
})

test('organisation: reaction counters are announced with their meaning', async ({ page }) => {
  await page.goto('/organisations/novatelecom')
  await expect(page.getByRole('img', { name: /^\d+ soutiens fictifs$/ }).first()).toBeAttached()
  await expect(page.getByRole('img', { name: /^\d+ expériences similaires fictives$/ }).first()).toBeAttached()
})
