import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// These tests switch the gateway on and off: they run in order, and are the only ones calling the API.
test.describe.configure({ mode: 'serial' })

async function login(page: Page, email: string, password: string) {
  await page.goto('/connexion')
  await page.getByLabel('Adresse e-mail').fill(email)
  await page.getByLabel('Mot de passe').fill(password)
  await page.getByRole('button', { name: 'SE CONNECTER' }).click()
  // Attendre la session : naviguer avant la redirection pouvait devancer le cookie.
  await expect(page).not.toHaveURL(/\/connexion$/)
}
async function setGateway(page: Page, enabled: boolean) {
  await page.goto('/admin/debug')
  const gateway = page.getByRole('checkbox', { name: /Agent Gateway/ })
  if (enabled) await gateway.check(); else await gateway.uncheck()
  await page.getByRole('button', { name: 'ENREGISTRER LES RÉGLAGES' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Réglages enregistrés.' })).toHaveText('Réglages enregistrés.')
}
let rpcId = 0
async function mcp(request: APIRequestContext, key: string, method: string, params?: unknown) {
  const response = await request.post('/api/mcp', {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: ++rpcId, method, ...(params === undefined ? {} : { params }) },
  })
  return { status: response.status(), body: await response.json() }
}

test('agent gateway: key, REST, MCP, personal space, revocation and global switch', async ({ page, browser, request }) => {
  const stamp = Date.now(), restTitle = `Ascenseur REST ${stamp}`, mcpTitle = `Guichet MCP ${stamp}`

  // 2-3. /admin/debug, then switch the gateway on (it starts disabled)
  await login(page, 'admin@fucklog.local', 'FuckLog-local-2026!')
  await page.getByRole('link', { name: /AGENTS ET API/ }).click()
  await expect(page).toHaveURL(/\/admin\/debug$/)
  expect((await request.get('/api/v1/health')).status()).toBe(200)
  await setGateway(page, true)
  expect((await (await request.get('/api/v1/health')).json()).data).toMatchObject({ agentGateway: { enabled: true }, restApi: { enabled: true }, mcpServer: { enabled: true } })

  // 4. A key for the test contributor, shown once
  await page.getByLabel('Nom de la clé').fill(`Agent de test ${stamp}`)
  await page.getByLabel('Compte associé').selectOption({ label: 'test@fucklog.local' })
  await page.getByRole('button', { name: 'GÉNÉRER LA CLÉ' }).click()
  const shown = page.getByRole('status').filter({ hasText: 'Copiez-la maintenant' }).locator('pre')
  await expect(shown).toHaveText(/^fl_/)
  const key = (await shown.textContent())?.trim() ?? ''
  await page.reload()
  await expect(page.getByText(key)).toHaveCount(0)
  const auth = { Authorization: `Bearer ${key}` }

  // 5. One request creates the case and its timeline
  const created = await request.post('/api/v1/cases', {
    headers: { ...auth, 'Idempotency-Key': `e2e-${stamp}` },
    data: { title: restTitle, description: 'Panne fictive.', organization: 'Réseau de transport fictif', category: 'Accessibilité PMR', incidentDate: '2026-12-11', location: { city: 'Clichy', latitude: 48.9045, longitude: 2.3218 }, events: [{ type: 'fact', date: '2026-12-11', description: 'Constat de la panne.' }] },
  })
  expect(created.status()).toBe(201)
  const restCase = (await created.json()).data.case
  expect(restCase).toMatchObject({ status: 'draft', title: restTitle })
  const replay = await request.post('/api/v1/cases', { headers: { ...auth, 'Idempotency-Key': `e2e-${stamp}` }, data: { title: restTitle, description: 'Panne fictive.', organization: 'Réseau de transport fictif', category: 'Accessibilité PMR', incidentDate: '2026-12-11', location: { city: 'Clichy', latitude: 48.9045, longitude: 2.3218 }, events: [{ type: 'fact', date: '2026-12-11', description: 'Constat de la panne.' }] } })
  expect((await replay.json()).data.case.id).toBe(restCase.id)

  // 7-9. MCP client: discovery, then a second case with evidence and events
  const init = await mcp(request, key, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } })
  expect(init.body.result.serverInfo.name).toBe('fucklog')
  const tools = (await mcp(request, key, 'tools/list')).body.result.tools.map((t: { name: string }) => t.name)
  expect(tools).toContain('create_case')
  const viaMcp = (await mcp(request, key, 'tools/call', { name: 'create_case', arguments: { title: mcpTitle, organization: 'Service public fictif' } })).body.result
  expect(viaMcp.isError).toBe(false)
  const mcpCaseId = viaMcp.structuredContent.data.case.id
  expect((await mcp(request, key, 'tools/call', { name: 'add_event', arguments: { caseId: mcpCaseId, type: 'complaint', date: '2026-12-12', description: 'Réclamation fictive envoyée.' } })).body.result.isError).toBe(false)
  expect((await mcp(request, key, 'tools/call', { name: 'add_evidence', arguments: { caseId: mcpCaseId, fileName: 'constat.txt', mimeType: 'text/plain', contentBase64: Buffer.from('Constat fictif.').toString('base64') } })).body.result.isError).toBe(false)
  const restEvidence = await request.post(`/api/v1/cases/${restCase.id}/evidence`, { headers: auth, multipart: { file: { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) } } })
  expect(restEvidence.status()).toBe(201)

  // Built-in tester of /admin/debug sends a real request
  await page.goto('/admin/debug#test')
  await page.getByLabel('Clé API (jamais enregistrée par cette page)').fill(key)
  await page.getByRole('button', { name: 'CRÉER UN DOSSIER DE TEST (REST)' }).click()
  await expect(page.getByText('Création REST — HTTP 201')).toBeVisible()
  await expect(page.locator('table').filter({ hasText: 'create_case' }).first()).toBeVisible()

  // 6. Both cases are immediately in the contributor's personal space, never public
  const contributor = await browser.newContext({ baseURL: page.url() })
  const own = await contributor.newPage()
  await login(own, 'test@fucklog.local', 'FuckLog-test-2026!')
  await expect(own.getByRole('link', { name: restTitle })).toBeVisible()
  await own.getByRole('link', { name: mcpTitle }).click()
  await expect(own.getByText('Réclamation fictive envoyée.')).toBeVisible()
  await own.getByRole('navigation', { name: 'Étapes de la déclaration' }).getByRole('button', { name: /Validation/ }).click()
  await expect(own.getByRole('link', { name: 'constat.txt' })).toBeVisible()
  await own.goto('/dossiers')
  await expect(own.getByText(restTitle)).toHaveCount(0)

  // The contributor corrects the REST case on the site: the organisation the agent wrote, missing from the catalogue, stays
  await own.goto(`/mes-dossiers/${restCase.id}`)
  await expect(own.getByText('Réseau de transport fictif')).toBeVisible()
  await own.getByRole('navigation', { name: 'Étapes de la déclaration' }).getByRole('button', { name: /Récit/ }).click()
  await own.getByLabel(/^Description des faits/).fill('Panne fictive, précisée sur le site.')
  await expect(own.getByText(/Brouillon enregistré à/)).toBeVisible()
  await contributor.close()
  const submitted = await request.post(`/api/v1/cases/${restCase.id}/submit`, { headers: auth })
  expect((await submitted.json()).data.case).toMatchObject({ status: 'submitted', organization: 'Réseau de transport fictif', description: 'Panne fictive, précisée sur le site.' })

  // Moderation sees what would be published, including the rounded position
  await page.goto(`/mes-dossiers/${restCase.id}`)
  const preview = page.getByRole('region', { name: 'CE QUI SERA PUBLIÉ' })
  for (const text of ['Réseau de transport fictif', 'Clichy', '48,9 ; 2,3', 'reste privé']) await expect(preview).toContainText(text)
  await expect(page.getByRole('region', { name: 'Organisme' })).toContainText('Réseau de transport fictif (hors catalogue)')

  // 10. Revocation is effective immediately, on both channels
  await page.goto('/admin/debug#cles')
  await page.getByRole('button', { name: new RegExp(`^Révoquer la clé Agent de test ${stamp}`) }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Clé révoquée' })).toContainText('Clé révoquée')
  const refused = await request.get('/api/v1/cases', { headers: auth })
  expect(refused.status()).toBe(401)
  expect((await refused.json()).error.code).toBe('API_KEY_REVOKED')
  expect((await mcp(request, key, 'tools/list')).status).toBe(401)

  // 11. Switching the gateway off refuses API calls without affecting the site
  await setGateway(page, false)
  const disabled = await request.get('/api/v1/organizations', { headers: auth })
  expect(disabled.status()).toBe(503)
  expect((await disabled.json()).error.code).toBe('SERVICE_DISABLED')
  expect((await request.post('/api/mcp', { headers: auth, data: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status()).toBe(503)
  await page.goto('/dossiers')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.goto('/mes-dossiers')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/MES DOSSIERS/)
})

test('agent gateway: /admin/debug is reserved to administrators', async ({ page, request }) => {
  await page.goto('/admin/debug')
  await expect(page).toHaveURL(/\/connexion$/)
  await login(page, 'test@fucklog.local', 'FuckLog-test-2026!')
  await page.goto('/admin/debug')
  await expect(page).toHaveURL(/\/mes-dossiers$/)
  expect((await request.get('/api/v1/cases')).status()).toBe(503)
})
