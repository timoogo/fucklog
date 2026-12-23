import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import db from './db'
import { apiError, isApiPermission, type ApiError, type ApiPermission } from '@/lib/agent-api'

/**
 * Agent Gateway core: settings, API keys, authentication, rate limiting, idempotency and request log.
 * Transports (REST, MCP) call these functions; business rules stay in the case service.
 */

export type Channel = 'rest' | 'mcp'

// --- Settings -----------------------------------------------------------------------

export type GatewaySettings = {
  gatewayEnabled: boolean; restEnabled: boolean; mcpEnabled: boolean
  rateLimitPerMinute: number; maxRequestBytes: number; maxFileBytes: number; keyTtlDays: number; logRetentionDays: number
}
type NumericSetting = 'rateLimitPerMinute' | 'maxRequestBytes' | 'maxFileBytes' | 'keyTtlDays' | 'logRetentionDays'

/** Bounds and environment defaults of the operational settings an administrator may change. */
export const numericSettings: Record<NumericSetting, { env: string; fallback: number; min: number; max: number }> = {
  rateLimitPerMinute: { env: 'FUCKLOG_API_RATE_LIMIT', fallback: 60, min: 1, max: 10000 },
  maxRequestBytes: { env: 'FUCKLOG_API_MAX_REQUEST_BYTES', fallback: 8 * 1024 * 1024, min: 1024, max: 16 * 1024 * 1024 },
  maxFileBytes: { env: 'FUCKLOG_API_MAX_FILE_BYTES', fallback: 5 * 1024 * 1024, min: 1024, max: 5 * 1024 * 1024 },
  keyTtlDays: { env: 'FUCKLOG_API_KEY_TTL_DAYS', fallback: 90, min: 0, max: 3650 },
  logRetentionDays: { env: 'FUCKLOG_API_LOG_RETENTION_DAYS', fallback: 30, min: 1, max: 365 },
}
/** Environment hard switches: `false` turns a service off whatever the administration says. */
export const serviceSwitches = { gatewayEnabled: 'FUCKLOG_AGENT_GATEWAY_ENABLED', restEnabled: 'FUCKLOG_REST_API_ENABLED', mcpEnabled: 'FUCKLOG_MCP_SERVER_ENABLED' } as const
type ServiceSetting = keyof typeof serviceSwitches
/** Defaults before any administrator choice: the gateway starts disabled. */
const serviceDefaults: Record<ServiceSetting, boolean> = { gatewayEnabled: false, restEnabled: true, mcpEnabled: true }

export const lockedByEnvironment = (setting: ServiceSetting) => process.env[serviceSwitches[setting]]?.trim().toLowerCase() === 'false'

function envNumber(setting: NumericSetting) {
  const { env, fallback, min, max } = numericSettings[setting]
  const value = Number(process.env[env])
  return process.env[env] && Number.isInteger(value) && value >= min && value <= max ? value : fallback
}

export function getSettings(): GatewaySettings {
  const stored = new Map((db.prepare('SELECT name, value FROM agent_settings').all() as { name: string; value: string }[]).map(r => [r.name, r.value]))
  const service = (key: ServiceSetting) => !lockedByEnvironment(key) && (stored.has(key) ? stored.get(key) === 'true' : serviceDefaults[key])
  const numeric = (key: NumericSetting) => {
    const value = Number(stored.get(key)), { min, max } = numericSettings[key]
    return stored.has(key) && Number.isInteger(value) && value >= min && value <= max ? value : envNumber(key)
  }
  return {
    gatewayEnabled: service('gatewayEnabled'), restEnabled: service('restEnabled'), mcpEnabled: service('mcpEnabled'),
    rateLimitPerMinute: numeric('rateLimitPerMinute'), maxRequestBytes: numeric('maxRequestBytes'), maxFileBytes: numeric('maxFileBytes'),
    keyTtlDays: numeric('keyTtlDays'), logRetentionDays: numeric('logRetentionDays'),
  }
}

export type SettingsUpdate = Partial<Record<ServiceSetting, boolean> & Record<NumericSetting, number>>
/** Stores administrator choices. Returns the names of rejected values; nothing is stored if any is invalid. */
export function updateSettings(update: SettingsUpdate): string[] {
  const invalid: string[] = []
  const rows: [string, string][] = []
  for (const [key, value] of Object.entries(update)) {
    if (key in serviceSwitches && typeof value === 'boolean') rows.push([key, String(value)])
    else if (key in numericSettings && typeof value === 'number') {
      const { min, max } = numericSettings[key as NumericSetting]
      if (Number.isInteger(value) && value >= min && value <= max) rows.push([key, String(value)]); else invalid.push(key)
    } else invalid.push(key)
  }
  if (!invalid.length) for (const [name, value] of rows) db.prepare('INSERT INTO agent_settings (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value=excluded.value').run(name, value)
  return invalid
}

/** Whether a channel accepts requests right now, checked on every request. */
export function channelEnabled(channel: Channel, settings = getSettings()) {
  return settings.gatewayEnabled && (channel === 'rest' ? settings.restEnabled : settings.mcpEnabled)
}

/** /admin/debug is on by default in development only; elsewhere it needs FUCKLOG_ADMIN_DEBUG_ENABLED=true. */
export function adminDebugEnabled() {
  const value = process.env.FUCKLOG_ADMIN_DEBUG_ENABLED?.trim().toLowerCase()
  return value === undefined || value === '' ? process.env.NODE_ENV === 'development' : value === 'true'
}

// --- API keys ---------------------------------------------------------------------

const keyPrefix = 'fl_'
const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')

export type ApiKeyRecord = {
  id: number; userId: number; userEmail: string; name: string; keyPrefix: string; permissions: ApiPermission[]
  createdAt: number; expiresAt: number | null; revokedAt: number | null; lastUsedAt: number | null
  state: 'active' | 'revoked' | 'expired'
}
type ApiKeyRow = { id: number; user_id: number; email: string; name: string; key_prefix: string; permissions: string; created_at: number; expires_at: number | null; revoked_at: number | null; last_used_at: number | null }
const toRecord = (r: ApiKeyRow, now = Date.now()): ApiKeyRecord => ({
  id: r.id, userId: r.user_id, userEmail: r.email, name: r.name, keyPrefix: r.key_prefix, permissions: (JSON.parse(r.permissions) as string[]).filter(isApiPermission),
  createdAt: r.created_at, expiresAt: r.expires_at, revokedAt: r.revoked_at, lastUsedAt: r.last_used_at,
  state: r.revoked_at !== null ? 'revoked' : r.expires_at !== null && r.expires_at <= now ? 'expired' : 'active',
})
const keySelect = 'SELECT api_keys.*, users.email FROM api_keys JOIN users ON users.id=api_keys.user_id'

export type NewApiKey = { userId: number; name: string; permissions: string[]; ttlDays?: number; createdBy: number }
export type KeyCreation = { ok: true; key: string; record: ApiKeyRecord } | { ok: false; error: string }

/** Creates a key bound to an active account. The plaintext key is returned once and never stored. */
export function createApiKey(input: NewApiKey, now = Date.now()): KeyCreation {
  const name = input.name.trim()
  if (!name || name.length > 100) return { ok: false, error: 'Nommez la clé (100 caractères maximum).' }
  const permissions = [...new Set(input.permissions)]
  if (!permissions.length || !permissions.every(isApiPermission)) return { ok: false, error: 'Choisissez au moins une permission valide.' }
  const user = db.prepare('SELECT id FROM users WHERE id=? AND active=1').get(input.userId)
  if (!user) return { ok: false, error: 'Associez la clé à un compte actif.' }
  const ttl = input.ttlDays ?? getSettings().keyTtlDays
  if (!Number.isInteger(ttl) || ttl < 0 || ttl > numericSettings.keyTtlDays.max) return { ok: false, error: 'Durée de validité invalide.' }
  const key = `${keyPrefix}${randomBytes(32).toString('base64url')}`
  const { lastInsertRowid } = db.prepare('INSERT INTO api_keys (user_id,name,key_prefix,key_hash,permissions,created_by,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(input.userId, name, key.slice(0, 10), hashKey(key), JSON.stringify(permissions), input.createdBy, now, ttl ? now + ttl * 86400000 : null)
  return { ok: true, key, record: toRecord(db.prepare(`${keySelect} WHERE api_keys.id=?`).get(lastInsertRowid) as ApiKeyRow, now) }
}

export const listApiKeys = () => (db.prepare(`${keySelect} ORDER BY api_keys.id DESC`).all() as ApiKeyRow[]).map(row => toRecord(row))
export function revokeApiKey(id: number, now = Date.now()) {
  return db.prepare('UPDATE api_keys SET revoked_at=? WHERE id=? AND revoked_at IS NULL').run(now, id).changes > 0
}

export type AuthenticatedKey = { id: number; userId: number; permissions: ApiPermission[] }
export type AccessResult = { ok: true; key: AuthenticatedKey } | { ok: false; error: ApiError; keyId: number | null; retryAfterSeconds?: number }

/** Resolves a bearer key: unknown, revoked, expired keys and keys of disabled accounts are refused. */
export function authenticate(authorization: string | null, now = Date.now()): AccessResult {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(authorization ?? '')
  if (!match?.[1]) return { ok: false, error: apiError('UNAUTHORIZED'), keyId: null }
  const row = db.prepare('SELECT api_keys.id, api_keys.user_id, api_keys.permissions, api_keys.expires_at, api_keys.revoked_at, users.active FROM api_keys JOIN users ON users.id=api_keys.user_id WHERE key_hash=?')
    .get(hashKey(match[1])) as { id: number; user_id: number; permissions: string; expires_at: number | null; revoked_at: number | null; active: number } | undefined
  if (!row || !row.active) return { ok: false, error: apiError('INVALID_API_KEY'), keyId: row?.id ?? null }
  if (row.revoked_at !== null) return { ok: false, error: apiError('API_KEY_REVOKED'), keyId: row.id }
  if (row.expires_at !== null && row.expires_at <= now) return { ok: false, error: apiError('API_KEY_EXPIRED'), keyId: row.id }
  db.prepare('UPDATE api_keys SET last_used_at=? WHERE id=?').run(now, row.id)
  return { ok: true, key: { id: row.id, userId: row.user_id, permissions: (JSON.parse(row.permissions) as string[]).filter(isApiPermission) } }
}

/** Requests made with this key during the last minute, excluding those already refused for rate limiting. */
export function rateLimited(keyId: number, settings = getSettings(), now = Date.now()) {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM api_request_log WHERE api_key_id=? AND created_at>? AND status<>429').get(keyId, now - 60000) as { count: number }
  return count >= settings.rateLimitPerMinute
}

/** Origin as the client addressed it (Host header), used for returned URLs and the origin check. */
export function requestOrigin(request: Request) {
  const url = new URL(request.url)
  return `${url.protocol}//${request.headers.get('host') ?? url.host}`
}
/**
 * Browsers send Origin on cross-site requests: a page of another site cannot call the API from a browser.
 * This does not protect against DNS rebinding, where Origin and Host are both the attacker's name: the API key does, as no page holds it.
 */
function sameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return true
  try { return new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host) } catch { return false }
}

/** Checks done once per HTTP request, before any operation: service switch, origin, key, rate limit. */
export function checkAccess(channel: Channel, request: Request, settings = getSettings(), now = Date.now()): AccessResult {
  if (!channelEnabled(channel, settings)) return { ok: false, error: apiError('SERVICE_DISABLED', [], `${channel === 'rest' ? 'REST API' : 'MCP server'} is disabled`), keyId: null }
  if (!sameOrigin(request)) return { ok: false, error: apiError('FORBIDDEN_ORIGIN'), keyId: null }
  const auth = authenticate(request.headers.get('authorization'), now)
  if (!auth.ok) return auth
  if (rateLimited(auth.key.id, settings, now)) return { ok: false, error: apiError('RATE_LIMITED'), keyId: auth.key.id, retryAfterSeconds: 60 }
  return auth
}

// --- Request body -------------------------------------------------------------------

/** Reads the body up to `maxBytes`, refusing larger bodies without buffering them. */
export async function readBody(request: Request, maxBytes: number): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; error: ApiError }> {
  const tooLarge = { ok: false as const, error: apiError('PAYLOAD_TOO_LARGE', [], `Request body exceeds ${maxBytes} bytes`) }
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) return tooLarge
  if (!request.body) return { ok: true, bytes: new Uint8Array() }
  const reader = request.body.getReader(), chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > maxBytes) { await reader.cancel(); return tooLarge }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return { ok: true, bytes }
}

// --- Idempotency --------------------------------------------------------------------

const idempotencyWindowMs = 24 * 3600000
export const validIdempotencyKey = (key: string) => /^[\x21-\x7e]{1,200}$/.test(key)
export const requestHash = (operation: string, input: unknown) => createHash('sha256').update(`${operation}\n${JSON.stringify(input)}`).digest('hex')

export type IdempotencyClaim = { state: 'new' } | { state: 'replay'; status: number; body: unknown } | { state: 'conflict'; reason: string }
/** Claims an idempotency key for a request. A finished identical request is replayed; any other reuse conflicts. */
export function claimIdempotencyKey(keyId: number, idempotencyKey: string, operation: string, hash: string, now = Date.now()): IdempotencyClaim {
  db.prepare('DELETE FROM idempotency_records WHERE created_at<?').run(now - idempotencyWindowMs)
  const inserted = db.prepare('INSERT OR IGNORE INTO idempotency_records (api_key_id,idempotency_key,operation,request_hash,created_at) VALUES (?,?,?,?,?)').run(keyId, idempotencyKey, operation, hash, now).changes
  if (inserted) return { state: 'new' }
  const row = db.prepare('SELECT operation, request_hash, response_status, response_body FROM idempotency_records WHERE api_key_id=? AND idempotency_key=?').get(keyId, idempotencyKey) as { operation: string; request_hash: string; response_status: number | null; response_body: string | null }
  if (row.operation !== operation || row.request_hash !== hash) return { state: 'conflict', reason: 'Idempotency key already used with a different request' }
  if (row.response_status === null || row.response_body === null) return { state: 'conflict', reason: 'A request with this idempotency key is still in progress' }
  return { state: 'replay', status: row.response_status, body: JSON.parse(row.response_body) }
}
/** Stores a successful response for replay, or releases the key after a failure so the client can retry. */
export function completeIdempotencyKey(keyId: number, idempotencyKey: string, status: number, body: unknown) {
  if (status < 300) db.prepare('UPDATE idempotency_records SET response_status=?, response_body=? WHERE api_key_id=? AND idempotency_key=?').run(status, JSON.stringify(body), keyId, idempotencyKey)
  else db.prepare('DELETE FROM idempotency_records WHERE api_key_id=? AND idempotency_key=?').run(keyId, idempotencyKey)
}

// --- Request log --------------------------------------------------------------------

/** Request metadata only: never bodies, keys, file contents or case data. */
export type RequestLogEntry = { apiKeyId: number | null; channel: Channel; operation: string; status: number; errorCode: string | null; durationMs: number }
export function logRequest(entry: RequestLogEntry, settings = getSettings(), now = Date.now()) {
  db.prepare('INSERT INTO api_request_log (api_key_id,channel,operation,status,error_code,duration_ms,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(entry.apiKeyId, entry.channel, entry.operation.slice(0, 64), entry.status, entry.errorCode, Math.round(entry.durationMs), now)
  db.prepare('DELETE FROM api_request_log WHERE created_at<?').run(now - settings.logRetentionDays * 86400000)
}
export type LoggedRequest = { id: number; keyName: string | null; userEmail: string | null; channel: Channel; operation: string; status: number; errorCode: string | null; durationMs: number; createdAt: number }
export function recentRequests(limit = 50): LoggedRequest[] {
  return db.prepare(`SELECT l.id, k.name AS keyName, u.email AS userEmail, l.channel, l.operation, l.status, l.error_code AS errorCode, l.duration_ms AS durationMs, l.created_at AS createdAt
    FROM api_request_log l LEFT JOIN api_keys k ON k.id=l.api_key_id LEFT JOIN users u ON u.id=k.user_id ORDER BY l.id DESC LIMIT ?`).all(limit) as LoggedRequest[]
}
