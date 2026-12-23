import 'server-only'
import { apiError, operations, type JsonSchema, type Operation } from '@/lib/agent-api'
import { buildOpenApiDocument } from '@/lib/openapi'
import db from './db'
import { channelEnabled, checkAccess, getSettings, logRequest, readBody, requestOrigin } from './agent-gateway'
import { failure, invokeOperation, type OperationResult } from './agent-operations'

/** REST transport of the Agent Gateway, mounted at /api/v1. */

const json = (result: { status: number; body: unknown }, headers: Record<string, string> = {}) =>
  Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store', ...headers } })

type Match = { op: Operation; params: Record<string, unknown> }
function route(method: string, segments: string[]): { match?: Match; allowed: string[] } {
  const allowed: string[] = []
  for (const op of operations) {
    const parts = op.path.split('/').filter(Boolean)
    if (parts.length !== segments.length) continue
    const params: Record<string, unknown> = {}
    const fits = parts.every((part, i) => {
      const segment = segments[i] ?? ''
      if (!part.startsWith('{')) return part === segment
      params[part.slice(1, -1)] = /^\d{1,15}$/.test(segment) ? Number(segment) : segment
      return true
    })
    if (!fits) continue
    if (op.method === method) return { match: { op, params }, allowed }
    allowed.push(op.method)
  }
  return { allowed }
}

/** Query strings are text: convert values to the type the schema expects. */
function queryInput(url: URL, schema: JsonSchema) {
  const input: Record<string, unknown> = {}
  for (const [key, value] of url.searchParams) {
    const type = schema.properties?.[key]?.type
    input[key] = type === 'integer' && /^-?\d{1,15}$/.test(value) ? Number(value) : value
  }
  return input
}

async function bodyInput(request: Request, op: Operation, maxBytes: number): Promise<{ ok: true; input: Record<string, unknown> } | { ok: false; result: OperationResult }> {
  const body = await readBody(request, maxBytes)
  if (!body.ok) return { ok: false, result: failure(body.error) }
  const type = request.headers.get('content-type') ?? ''
  if (op.name === 'add_evidence' && type.startsWith('multipart/form-data')) {
    const form = await new Response(body.bytes, { headers: { 'content-type': type } }).formData().catch(() => null)
    const file = form?.get('file')
    if (!(file instanceof File)) return { ok: false, result: failure(apiError('VALIDATION_ERROR', [{ field: 'file', message: 'is required (multipart field "file")' }])) }
    return { ok: true, input: { fileName: file.name, mimeType: file.type, contentBase64: Buffer.from(await file.arrayBuffer()).toString('base64') } }
  }
  if (!body.bytes.length) return { ok: true, input: {} }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(body.bytes))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, result: failure(apiError('VALIDATION_ERROR', [{ field: '(root)', message: 'expected a JSON object' }])) }
    return { ok: true, input: parsed as Record<string, unknown> }
  } catch {
    return { ok: false, result: failure(apiError('INVALID_JSON')) }
  }
}

function health() {
  const settings = getSettings()
  let database = 'ok'
  try { db.prepare('SELECT 1').get() } catch { database = 'error' }
  return { status: database === 'ok' ? 200 : 503, body: { success: true, data: {
    status: database === 'ok' ? 'ok' : 'degraded', database,
    agentGateway: { enabled: settings.gatewayEnabled }, restApi: { enabled: channelEnabled('rest', settings) }, mcpServer: { enabled: channelEnabled('mcp', settings) },
  } } }
}

export async function handleRestRequest(request: Request, segments: string[]): Promise<Response> {
  const started = performance.now(), method = request.method.toUpperCase(), url = new URL(request.url), origin = requestOrigin(request)
  if (method === 'GET' && segments.length === 1 && segments[0] === 'health') return json(health())

  const settings = getSettings()
  if (method === 'GET' && segments.length === 1 && segments[0] === 'openapi.json') {
    if (!channelEnabled('rest', settings)) return json(failure(apiError('SERVICE_DISABLED', [], 'REST API is disabled')))
    return Response.json(buildOpenApiDocument(origin), { headers: { 'Cache-Control': 'no-store' } })
  }

  const { match, allowed } = route(method, segments)
  // Unknown paths are logged under a fixed name: a URL may carry arbitrary client data.
  const operation = match?.op.name ?? 'unknown_endpoint'
  const access = checkAccess('rest', request, settings)
  let result: OperationResult, headers: Record<string, string> = {}
  if (!access.ok) {
    result = failure(access.error)
    if (access.retryAfterSeconds) headers = { 'Retry-After': String(access.retryAfterSeconds) }
  } else if (!match) {
    result = failure(allowed.length ? apiError('METHOD_NOT_ALLOWED') : apiError('NOT_FOUND', [], 'Unknown endpoint: see /api/v1/openapi.json'))
    if (allowed.length) headers = { Allow: [...new Set(allowed)].sort().join(', ') }
  } else {
    const input = match.op.method === 'GET' || match.op.method === 'DELETE' ? { ok: true as const, input: queryInput(url, match.op.input) } : await bodyInput(request, match.op, settings.maxRequestBytes)
    result = input.ok
      ? invokeOperation({ key: access.key, operation: match.op.name, input: { ...input.input, ...match.params }, idempotencyKey: request.headers.get('idempotency-key'), origin })
      : input.result
  }
  logRequest({ apiKeyId: access.ok ? access.key.id : access.keyId, channel: 'rest', operation, status: result.status, errorCode: result.errorCode, durationMs: performance.now() - started }, settings)
  return json(result, headers)
}
