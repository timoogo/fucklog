import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { routes } from './routes'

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
