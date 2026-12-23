// @vitest-environment node
import '@/test/server-env'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import db, { passwordHash } from '@/lib/server/db'
import { createApiKey, getSettings, recentRequests, revokeApiKey, updateSettings } from '@/lib/server/agent-gateway'
import { handleRestRequest } from '@/lib/server/rest-api'
import { handleMcpRequest } from '@/lib/server/mcp-server'
import { apiPermissions, type ApiPermission } from '@/lib/agent-api'
import { buildOpenApiDocument } from '@/lib/openapi'
import { emptyDraft, savablePayload } from '@/lib/declaration'
import { getCase, updateCase } from '@/lib/server/cases'
import { proposeOrganisation, rejectOrganisation } from '@/lib/server/organisations'

const origin = 'http://localhost:3000'
function newUser(email: string, role: 'user' | 'admin' = 'user') {
  return Number(db.prepare('INSERT INTO users (email,password,role) VALUES (?,?,?)').run(email, passwordHash('password-test-local'), role).lastInsertRowid)
}
const alice = newUser('alice@example.test'), bob = newUser('bob@example.test'), admin = newUser('moderator@example.test', 'admin')
function key(userId: number, permissions: readonly ApiPermission[] = apiPermissions, options: { ttlDays?: number; now?: number } = {}) {
  const created = createApiKey({ userId, name: 'test', permissions: [...permissions], ttlDays: options.ttlDays ?? 0, createdBy: admin }, options.now)
  if (!created.ok) throw new Error(created.error)
  return created.key
}
const aliceKey = key(alice), bobKey = key(bob), adminKey = key(admin)

/** Responses are read with Response.json(), untyped: tests assert on their shape. */
const readJson = (response: Response) => response.json()
async function rest(method: string, path: string, options: { key?: string | null; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...options.headers }
  if (options.key !== null) headers.authorization = `Bearer ${options.key ?? aliceKey}`
  if (options.body !== undefined && !(options.body instanceof FormData)) headers['content-type'] = 'application/json'
  const request = new Request(`${origin}/api/v1${path}`, { method, headers, body: options.body instanceof FormData ? options.body : options.body === undefined ? undefined : JSON.stringify(options.body) })
  const response = await handleRestRequest(request, path.split('?')[0]!.split('/').filter(Boolean))
  return { status: response.status, headers: response.headers, body: await readJson(response) }
}
let rpcId = 0
async function mcp(message: Record<string, unknown>, options: { key?: string | null; method?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }
  if (options.key !== null) headers.authorization = `Bearer ${options.key ?? aliceKey}`
  const method = options.method ?? 'POST'
  const response = await handleMcpRequest(new Request(`${origin}/api/mcp`, { method, headers, body: method === 'POST' ? JSON.stringify({ jsonrpc: '2.0', ...message }) : undefined }))
  return { status: response.status, body: response.status === 202 ? null : await readJson(response) }
}
const callTool = (name: string, args: Record<string, unknown>, options: { key?: string | null } = {}) => mcp({ id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }, options)

const example = {
  title: 'Ascenseur hors service', description: 'Un ascenseur est hors service malgré un état officiel indiquant un fonctionnement normal.',
  organization: 'Transports fictifs', category: 'Accessibilité PMR', incidentDate: '2026-12-11', location: { city: 'Clichy', latitude: 48.904497, longitude: 2.321806 },
  events: [{ type: 'fact', date: '2026-12-11', description: 'Constat de la panne.' }, { type: 'fact', date: '2026-12-11', description: 'Consultation des informations officielles contradictoires.' }],
}
const casesOf = (userId: number) => (db.prepare('SELECT COUNT(*) AS n FROM dossiers WHERE owner_id=?').get(userId) as { n: number }).n

beforeEach(() => { updateSettings({ gatewayEnabled: true, restEnabled: true, mcpEnabled: true, rateLimitPerMinute: 10000, maxRequestBytes: 8 * 1024 * 1024, maxFileBytes: 5 * 1024 * 1024 }) })
afterEach(() => { delete process.env.FUCKLOG_AGENT_GATEWAY_ENABLED })

describe('service switches', () => {
  it('starts disabled, and the health endpoint reports each service without a key', async () => {
    db.prepare("DELETE FROM agent_settings WHERE name='gatewayEnabled'").run()
    expect(getSettings().gatewayEnabled).toBe(false)
    expect((await rest('POST', '/cases', { body: {} })).body.error?.code).toBe('SERVICE_DISABLED')
    const health = await rest('GET', '/health', { key: null })
    expect(health.status).toBe(200)
    expect(health.body.data).toMatchObject({ status: 'ok', agentGateway: { enabled: false }, restApi: { enabled: false }, mcpServer: { enabled: false } })
  })

  it('disables REST and MCP independently, server side', async () => {
    updateSettings({ restEnabled: false })
    expect((await rest('GET', '/categories')).status).toBe(503)
    expect((await callTool('list_categories', {})).body.result.structuredContent.success).toBe(true)
    updateSettings({ restEnabled: true, mcpEnabled: false })
    expect((await rest('GET', '/categories')).status).toBe(200)
    expect((await callTool('list_categories', {})).status).toBe(503)
  })

  it('lets the environment force the gateway off whatever the administration says', async () => {
    process.env.FUCKLOG_AGENT_GATEWAY_ENABLED = 'false'
    expect(getSettings().gatewayEnabled).toBe(false)
    expect((await rest('GET', '/categories')).body.error?.code).toBe('SERVICE_DISABLED')
    expect((await mcp({ id: 1, method: 'ping' })).status).toBe(503)
  })
})

describe('REST API', () => {
  it('creates a draft case with its timeline in one request, and returns its id and URL', async () => {
    const { status, body } = await rest('POST', '/cases', { body: example })
    expect(status).toBe(201)
    expect(body.data?.case).toMatchObject({ status: 'draft', organization: 'Transports fictifs', incidentDate: '2026-12-11', missingFields: [], publishedAt: null, publicUrl: null })
    expect(body.data?.case.url).toBe(`${origin}/mes-dossiers/${body.data?.case.id}`)
    expect(body.data?.events).toHaveLength(2)
    expect(body.data?.events[0]).toMatchObject({ type: 'fact', date: '2026-12-11' })
    const stored = db.prepare('SELECT owner_id, status FROM dossiers WHERE id=?').get(body.data?.case.id)
    expect(stored).toEqual({ owner_id: alice, status: 'draft' })
  })

  it('saves an incomplete case as a draft listing the missing fields', async () => {
    const { status, body } = await rest('POST', '/cases', { body: { title: 'Un titre seulement' } })
    expect(status).toBe(201)
    expect(body.data?.case.missingFields).toEqual(['description', 'organization', 'category', 'incidentDate'])
  })

  it('replays an identical request sent with the same Idempotency-Key, and refuses a different one', async () => {
    const before = casesOf(alice)
    const first = await rest('POST', '/cases', { body: example, headers: { 'idempotency-key': 'demo-case-001' } })
    const second = await rest('POST', '/cases', { body: example, headers: { 'idempotency-key': 'demo-case-001' } })
    expect(second.status).toBe(201)
    expect(second.body.data?.case.id).toBe(first.body.data?.case.id)
    expect(casesOf(alice)).toBe(before + 1)
    const other = await rest('POST', '/cases', { body: { ...example, title: 'Autre' }, headers: { 'idempotency-key': 'demo-case-001' } })
    expect(other.status).toBe(409)
    expect(other.body.error?.code).toBe('IDEMPOTENCY_CONFLICT')
    // Keys are scoped to the API key: another account may reuse the same value.
    expect((await rest('POST', '/cases', { key: bobKey, body: example, headers: { 'idempotency-key': 'demo-case-001' } })).status).toBe(201)
  })

  it('validates input and names every faulty field in English', async () => {
    const { status, body } = await rest('POST', '/cases', { body: { incidentDate: '2026-02-31', organisation: 'typo', location: { latitude: 48 } } })
    expect(status).toBe(422)
    expect(body.error?.code).toBe('VALIDATION_ERROR')
    expect(body.error?.details).toEqual([{ field: 'organisation', message: 'is not a known field' }])
    const service = await rest('POST', '/cases', { body: { incidentDate: '2026-02-31' } })
    expect(service.body.error?.details).toEqual([{ field: 'incidentDate', message: 'must be a valid calendar date (YYYY-MM-DD)' }])
    expect((await rest('POST', '/cases', { body: '{not json' as unknown })).body.error?.code).toBe('VALIDATION_ERROR')
    const raw = await handleRestRequest(new Request(`${origin}/api/v1/cases`, { method: 'POST', headers: { authorization: `Bearer ${aliceKey}` }, body: '{not json' }), ['cases'])
    expect((await readJson(raw)).error.code).toBe('INVALID_JSON')
  })

  it('updates only the given fields, then submits to moderation without ever publishing', async () => {
    const id = (await rest('POST', '/cases', { body: { title: 'Brouillon' } })).body.data?.case.id
    const incomplete = await rest('POST', `/cases/${id}/submit`)
    expect(incomplete.status).toBe(422)
    expect(incomplete.body.error).toMatchObject({ code: 'INCOMPLETE_CASE', details: expect.arrayContaining([{ field: 'incidentDate', message: 'is required' }]) })
    const patched = await rest('PATCH', `/cases/${id}`, { body: { description: 'Récit.', organization: 'Org', category: 'Cat', incidentDate: '2026-12-01' } })
    expect(patched.body.data?.case).toMatchObject({ title: 'Brouillon', missingFields: [] })
    const submitted = await rest('POST', `/cases/${id}/submit`)
    expect(submitted.body.data?.case).toMatchObject({ status: 'submitted', publishedAt: null })
    expect((await rest('PATCH', `/cases/${id}`, { body: { title: 'x' } })).body.error?.code).toBe('INVALID_TRANSITION')
    expect(db.prepare("SELECT COUNT(*) AS n FROM dossiers WHERE status='published' AND owner_id=?").get(alice)).toEqual({ n: 0 })
  })

  it.each([
    ['REST', async (id: number, fields: Record<string, unknown>) => (await rest('PATCH', `/cases/${id}`, { body: fields })).body],
    ['MCP', async (id: number, fields: Record<string, unknown>) => (await callTool('update_case', { caseId: id, ...fields })).body.result.structuredContent],
  ])('tells an absent field from an erased one, zero coordinates included (%s)', async (_channel, update) => {
    const created = (await rest('POST', '/cases', { body: { ...example, location: { city: 'Clichy', latitude: 0, longitude: 0 } } })).body.data.case
    const stable = (resource: Record<string, unknown>) => ({ ...resource, updatedAt: null })
    const renamed = (await update(created.id, { title: 'Titre corrigé' })).data.case
    expect(stable(renamed)).toEqual({ ...stable(created), title: 'Titre corrigé' })
    expect(renamed.location).toMatchObject({ city: 'Clichy', latitude: 0, longitude: 0 })
    const erased = (await update(created.id, { description: '', incidentDate: null })).data.case
    expect(stable(erased)).toEqual({ ...stable(renamed), description: '', incidentDate: null, missingFields: ['description', 'incidentDate'] })
  })

  it('adds, lists and removes evidence and events without ever returning file contents', async () => {
    const id = (await rest('POST', '/cases', { body: { title: 'Avec preuves' } })).body.data?.case.id
    const added = await rest('POST', `/cases/${id}/evidence`, { body: { fileName: 'constat.txt', mimeType: 'text/plain', contentBase64: Buffer.from('pièce fictive').toString('base64') } })
    expect(added.status).toBe(201)
    expect(added.body.data?.evidence).toMatchObject({ fileName: 'constat.txt', mimeType: 'text/plain', sizeBytes: 14 })
    const form = new FormData()
    form.append('file', new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], 'scan.pdf', { type: 'application/pdf' }))
    expect((await rest('POST', `/cases/${id}/evidence`, { body: form })).status).toBe(201)
    const disguised = await rest('POST', `/cases/${id}/evidence`, { body: { fileName: 'x.png', mimeType: 'image/png', contentBase64: Buffer.from('<svg/>').toString('base64') } })
    expect(disguised.body.error?.code).toBe('UNSUPPORTED_FILE')
    const listed = await rest('GET', `/cases/${id}/evidence`)
    expect(listed.body.data?.evidence.map((e: { fileName: string }) => e.fileName)).toEqual(['constat.txt', 'scan.pdf'])
    expect(JSON.stringify(listed.body)).not.toContain('pièce fictive')
    expect((await rest('DELETE', `/cases/${id}/evidence/${added.body.data?.evidence.id}`)).body.data).toEqual({ removed: true, id: added.body.data?.evidence.id })

    const event = await rest('POST', `/cases/${id}/events`, { body: { type: 'response', date: '2026-12-12', description: 'Réponse reçue.' } })
    expect(event.body.data?.event).toMatchObject({ type: 'response' })
    expect((await rest('GET', `/cases/${id}/events`)).body.data?.events).toHaveLength(1)
    expect((await rest('DELETE', `/cases/${id}/events/${event.body.data?.event.id}`)).status).toBe(200)
    expect((await rest('GET', `/cases/${id}`)).body.data?.events).toEqual([])
  })

  it('lists and filters reference data', async () => {
    db.prepare('INSERT OR IGNORE INTO organisations (name) VALUES (?)').run('Régie fictive des transports')
    expect((await rest('GET', '/organizations?query=regie')).body.data).toEqual({ organizations: ['Régie fictive des transports'] })
    expect((await rest('GET', '/categories')).body.data?.categories).toContain('Service public')
  })

  it('answers unknown endpoints and methods explicitly', async () => {
    expect((await rest('GET', '/nope-secret-9b1c')).body.error?.code).toBe('NOT_FOUND')
    expect(recentRequests(1)[0]?.operation).toBe('unknown_endpoint')
    const wrong = await rest('PUT', '/cases')
    expect(wrong.status).toBe(405)
    expect(wrong.headers.get('allow')).toBe('GET, POST')
  })
})

describe('keys, permissions and isolation', () => {
  it('refuses missing, invalid, revoked and expired keys, and keys of disabled accounts', async () => {
    expect((await rest('GET', '/categories', { key: null })).body.error?.code).toBe('UNAUTHORIZED')
    expect((await rest('GET', '/categories', { key: 'fl_not-a-real-key' })).body.error?.code).toBe('INVALID_API_KEY')
    const revoked = key(alice)
    expect((await rest('GET', '/categories', { key: revoked })).status).toBe(200)
    const id = (db.prepare('SELECT id FROM api_keys ORDER BY id DESC LIMIT 1').get() as { id: number }).id
    expect(revokeApiKey(id)).toBe(true)
    expect((await rest('GET', '/categories', { key: revoked })).body.error?.code).toBe('API_KEY_REVOKED')
    expect((await mcp({ id: 1, method: 'tools/list' }, { key: revoked })).status).toBe(401)
    const expired = key(alice, apiPermissions, { ttlDays: 1, now: Date.now() - 2 * 86400000 })
    expect((await rest('GET', '/categories', { key: expired })).body.error?.code).toBe('API_KEY_EXPIRED')
    const carol = newUser('carol@example.test'), carolKey = key(carol)
    db.prepare('UPDATE users SET active=0 WHERE id=?').run(carol)
    expect((await rest('GET', '/categories', { key: carolKey })).body.error?.code).toBe('INVALID_API_KEY')
  })

  it('refuses to create keys without an active account or permission', () => {
    expect(createApiKey({ userId: 9999, name: 'x', permissions: ['cases:read'], createdBy: admin }).ok).toBe(false)
    expect(createApiKey({ userId: alice, name: 'x', permissions: [], createdBy: admin }).ok).toBe(false)
    expect(createApiKey({ userId: alice, name: 'x', permissions: ['cases:delete'], createdBy: admin }).ok).toBe(false)
  })

  it('enforces each permission', async () => {
    const readOnly = key(alice, ['reference:read', 'cases:read'])
    const refused = await rest('POST', '/cases', { key: readOnly, body: example })
    expect(refused.status).toBe(403)
    expect(refused.body.error).toMatchObject({ code: 'INSUFFICIENT_PERMISSION', details: [{ message: 'requires cases:write' }] })
    expect((await rest('GET', '/cases', { key: readOnly })).status).toBe(200)
    const id = (await rest('POST', '/cases', { body: { title: 'x' } })).body.data?.case.id
    expect((await rest('POST', `/cases/${id}/submit`, { key: key(alice, ['cases:read', 'cases:write']) })).body.error?.code).toBe('INSUFFICIENT_PERMISSION')
    expect((await callTool('add_evidence', { caseId: id, fileName: 'a.txt', mimeType: 'text/plain', contentBase64: 'YQ==' }, { key: key(alice, ['evidence:read']) })).body.result.structuredContent.error.code).toBe('INSUFFICIENT_PERMISSION')
  })

  it('isolates accounts, including from keys of administrators', async () => {
    const id = (await rest('POST', '/cases', { body: example })).body.data?.case.id
    for (const other of [bobKey, adminKey]) {
      expect((await rest('GET', `/cases/${id}`, { key: other })).status).toBe(404)
      expect((await rest('GET', `/cases/${id}/evidence`, { key: other })).status).toBe(404)
      expect((await rest('PATCH', `/cases/${id}`, { key: other, body: { title: 'pirate' } })).status).toBe(404)
      expect((await rest('GET', '/cases', { key: other })).body.data?.cases.map((c: { id: number }) => c.id)).not.toContain(id)
    }
    const published = db.prepare("SELECT id FROM dossiers WHERE status='published' LIMIT 1").get() as { id: number }
    expect((await rest('GET', `/cases/${published.id}`)).status).toBe(404)
  })

  it('refuses cross-origin requests', async () => {
    expect((await rest('GET', '/categories', { headers: { origin: 'https://evil.example' } })).body.error?.code).toBe('FORBIDDEN_ORIGIN')
    expect((await rest('GET', '/categories', { headers: { origin } })).status).toBe(200)
    // Behind next start, request.url and the Host header may name the same server differently: Host wins.
    expect((await rest('GET', '/categories', { headers: { origin: 'http://127.0.0.1:3217', host: '127.0.0.1:3217' } })).status).toBe(200)
    expect((await rest('GET', '/categories', { headers: { origin: 'http://127.0.0.1:3217', host: 'localhost:3217' } })).body.error?.code).toBe('FORBIDDEN_ORIGIN')
  })
})

describe('limits and logs', () => {
  it('limits the number of requests per key and per minute', async () => {
    updateSettings({ rateLimitPerMinute: 3 })
    const limited = key(alice)
    for (let i = 0; i < 3; i++) expect((await rest('GET', '/categories', { key: limited })).status).toBe(200)
    const refused = await rest('GET', '/categories', { key: limited })
    expect(refused.status).toBe(429)
    expect(refused.headers.get('retry-after')).toBe('60')
    expect((await callTool('list_categories', {}, { key: limited })).status).toBe(429)
    // The limit is per key: a fresh key of the same account is not affected.
    expect((await rest('GET', '/categories', { key: key(alice) })).status).toBe(200)
  })

  it('limits the size of requests and files', async () => {
    updateSettings({ maxRequestBytes: 1024, maxFileBytes: 1024 })
    expect((await rest('POST', '/cases', { body: { description: 'x'.repeat(2000) } })).body.error?.code).toBe('PAYLOAD_TOO_LARGE')
    updateSettings({ maxRequestBytes: 8 * 1024 * 1024 })
    const id = (await rest('POST', '/cases', { body: { title: 'x' } })).body.data?.case.id
    const big = await rest('POST', `/cases/${id}/evidence`, { body: { fileName: 'a.txt', mimeType: 'text/plain', contentBase64: Buffer.from('a'.repeat(2000)).toString('base64') } })
    expect(big.body.error?.code).toBe('FILE_TOO_LARGE')
    expect(updateSettings({ maxFileBytes: 6 * 1024 * 1024 })).toEqual(['maxFileBytes'])
  })

  it('logs request metadata only: no key, no body, no case content', async () => {
    await rest('POST', '/cases', { body: { title: 'Titre secret 7f3a', description: 'Récit secret 7f3a' } })
    await rest('GET', '/categories', { key: `fl_${'x'.repeat(43)}` })
    const logs = recentRequests(5)
    expect(logs[0]).toMatchObject({ channel: 'rest', operation: 'list_categories', status: 401, errorCode: 'INVALID_API_KEY', keyName: null })
    expect(logs[1]).toMatchObject({ operation: 'create_case', status: 201, userEmail: 'alice@example.test' })
    const stored = JSON.stringify(db.prepare('SELECT * FROM api_request_log').all())
    expect(stored).not.toMatch(/7f3a|fl_/)
    expect(JSON.stringify(db.prepare('SELECT * FROM api_keys').all())).not.toContain(aliceKey)
  })
})

describe('MCP server', () => {
  it('initializes, lists its tools and answers pings', async () => {
    const init = await mcp({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })
    expect(init.body.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'fucklog' }, capabilities: { tools: {} } })
    expect(init.body.result.instructions).toContain('Never invent facts')
    expect((await mcp({ id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } })).body.result.protocolVersion).toBe('2025-11-25')
    expect((await mcp({ method: 'notifications/initialized' })).status).toBe(202)
    const tools = (await mcp({ id: 3, method: 'tools/list' })).body.result.tools as { name: string; inputSchema: { type: string; properties: Record<string, unknown> }; annotations: { readOnlyHint: boolean } }[]
    expect(tools.map(t => t.name).sort()).toEqual(['add_event', 'add_evidence', 'create_case', 'get_case', 'list_categories', 'list_events', 'list_evidence', 'list_organizations', 'remove_event', 'remove_evidence', 'search_cases', 'submit_case', 'update_case'])
    expect(tools.find(t => t.name === 'create_case')?.inputSchema.properties).toHaveProperty('idempotencyKey')
    expect(tools.find(t => t.name === 'list_categories')?.annotations.readOnlyHint).toBe(true)
    expect((await mcp({ id: 4, method: 'ping' })).body.result).toEqual({})
  })

  it('creates a case and completes it through tools, as the key owner', async () => {
    const created = await callTool('create_case', { ...example, idempotencyKey: 'mcp-case-1' })
    const result = created.body.result
    expect(result.isError).toBe(false)
    expect(result.structuredContent.data.case).toMatchObject({ status: 'draft', title: example.title })
    expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent)
    const id = result.structuredContent.data.case.id
    expect((await callTool('create_case', { ...example, idempotencyKey: 'mcp-case-1' })).body.result.structuredContent.data.case.id).toBe(id)
    expect((await callTool('add_event', { caseId: id, type: 'complaint', date: '2026-12-12', description: 'Réclamation envoyée.' })).body.result.isError).toBe(false)
    expect((await callTool('add_evidence', { caseId: id, fileName: 'photo.png', mimeType: 'image/png', contentBase64: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64') })).body.result.isError).toBe(false)
    expect((await callTool('get_case', { caseId: id })).body.result.structuredContent.data.events).toHaveLength(3)
    expect((await callTool('search_cases', { query: 'Ascenseur' })).body.result.structuredContent.data.cases.length).toBeGreaterThan(0)
    expect((await callTool('get_case', { caseId: id }, { key: bobKey })).body.result.structuredContent.error.code).toBe('NOT_FOUND')
  })

  it('reports tool errors as results, and protocol errors as JSON-RPC errors', async () => {
    const invalid = (await callTool('create_case', { incidentDate: 'hier' })).body.result
    expect(invalid.isError).toBe(true)
    expect(invalid.structuredContent.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ field: 'incidentDate' }] })
    expect((await callTool('delete_everything', {})).body.error.code).toBe(-32602)
    expect((await mcp({ id: 9, method: 'resources/list' })).body.error.code).toBe(-32601)
    const unauthenticated = await mcp({ id: 10, method: 'tools/list' }, { key: null })
    expect(unauthenticated.status).toBe(401)
    expect(unauthenticated.body.error.data.code).toBe('UNAUTHORIZED')
    expect((await mcp({}, { method: 'GET' })).status).toBe(405)
  })
})

describe('OpenAPI document', () => {
  it('describes every operation with its path and method', () => {
    const document = buildOpenApiDocument(origin) as { servers: { url: string }[]; paths: Record<string, Record<string, { operationId: string }>> }
    expect(document.servers[0]?.url).toBe(`${origin}/api/v1`)
    expect(document.paths['/cases']?.post?.operationId).toBe('create_case')
    expect(document.paths['/cases/{caseId}/evidence/{evidenceId}']?.delete?.operationId).toBe('remove_evidence')
    expect(Object.values(document.paths).flatMap(Object.values)).toHaveLength(14)
  })
})

describe('one case shared between an agent and the web declaration', () => {
  const owner = { userId: alice, isAdmin: false }
  /** What the browser sends when the owner edits one field: the whole draft, as loaded from the case. */
  function saveFromBrowser(id: number, title: string) {
    const c = getCase(owner, id)
    const { payload } = savablePayload({ ...emptyDraft, title, description: c.description, organisation: c.organisation, organisation_id: c.organisation_id, category: c.category, incident_date: c.incident_date, city: c.city })
    updateCase(owner, id, payload, { expectedRevision: c.revision })
  }

  it.each(['REST', 'MCP'])('keeps an organisation missing from the catalogue that was written through %s', async channel => {
    const body = { title: 'Dossier d’agent', description: 'Récit.', organization: `Société Hors Catalogue ${channel}`, category: 'Transport', incidentDate: '2026-12-11' }
    const id: number = channel === 'REST' ? (await rest('POST', '/cases', { body })).body.data.case.id : (await callTool('create_case', body)).body.result.structuredContent.data.case.id
    saveFromBrowser(id, 'Titre corrigé sur le site')
    const expected = { title: 'Titre corrigé sur le site', organization: body.organization, missingFields: [] }
    expect((await rest('GET', `/cases/${id}`)).body.data.case).toMatchObject(expected)
    expect((await callTool('get_case', { caseId: id })).body.result.structuredContent.data.case).toMatchObject(expected)
  })

  it('lets an agent change a private case, finalized on the site but not submitted', async () => {
    const id: number = (await rest('POST', '/cases', { body: { title: 'Titre' } })).body.data.case.id
    db.prepare("UPDATE dossiers SET status='private' WHERE id=?").run(id)
    expect((await rest('PATCH', `/cases/${id}`, { body: { title: 'Par REST' } })).body.data.case).toMatchObject({ status: 'private', title: 'Par REST' })
    expect((await callTool('update_case', { caseId: id, title: 'Par MCP' })).body.result.structuredContent.data.case).toMatchObject({ status: 'private', title: 'Par MCP' })
  })

  it('reports a rejected organisation as missing, and refuses the submission, on both channels', async () => {
    const { id: organisationId } = proposeOrganisation(owner, { name: 'Organisme rejeté par la suite' }).organisation
    const body = { title: 'Titre', description: 'Récit.', organization: 'Organisme rejeté par la suite', category: 'Transport', incidentDate: '2026-12-11' }
    const id: number = (await rest('POST', '/cases', { body })).body.data.case.id
    rejectOrganisation({ userId: admin, isAdmin: true }, organisationId)
    const details = [{ field: 'organization', message: 'was rejected by the administration: choose another one' }]
    expect((await rest('GET', `/cases/${id}`)).body.data.case.missingFields).toEqual(['organization'])
    expect((await rest('POST', `/cases/${id}/submit`)).body.error).toMatchObject({ code: 'INCOMPLETE_CASE', details })
    expect((await callTool('get_case', { caseId: id })).body.result.structuredContent.data.case.missingFields).toEqual(['organization'])
    expect((await callTool('submit_case', { caseId: id })).body.result.structuredContent.error).toMatchObject({ code: 'INCOMPLETE_CASE', details })
  })
})
