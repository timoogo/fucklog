import { defineConfig, devices } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.FUCKLOG_DATA_DIR = mkdtempSync(join(tmpdir(), 'fucklog-e2e-'))
// The production build hides /admin/debug unless explicitly enabled.
process.env.FUCKLOG_ADMIN_DEBUG_ENABLED = 'true'

const port = Number(process.env.E2E_PORT ?? 3217)
const isCI = !!process.env.CI

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'fr-FR',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // E2E runs against the production build, like real users.
  webServer: {
    command: `node scripts/seed-e2e.mjs && pnpm build && pnpm start --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    // Never reuse an unknown server: a foreign app on this port would be tested silently.
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
