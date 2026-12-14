import 'server-only'
import { apiError, errorStatus, operationByName, operations, type ApiError, type JsonSchema } from '@/lib/agent-api'
import { checkAccess, getSettings, logRequest, readBody, requestOrigin } from './agent-gateway'
import { invokeOperation } from './agent-operations'

/**
 * MCP server of the Agent Gateway, over the Streamable HTTP transport in stateless mode:
 * every POST carries one JSON-RPC message and gets a JSON response (no SSE stream, no session).
 */

export const mcpProtocolVersions = ['2025-11-25', '2025-06-18', '2025-03-26'] as const
export const mcpServerInfo = { name: 'fucklog', title: 'FuckLog', version: '1.0.0' }

export const mcpInstructions = `FuckLog records cases: malfunctions of organizations told by a contributor, with a dated timeline and private evidence.
You act as the owner of the API key, within its permissions. Typical flow when the user tells you about an incident:
1. list_organizations and list_categories to reuse exact existing names when one fits.
2. create_case with the facts the user stated, and its timeline in "events". Everything is optional: an incomplete case is saved as a draft and "missingFields" says what is still needed.
3. add_event for later steps (complaint = action by the user, response = answer from the organization, resolution).
4. add_evidence only for files the user explicitly gave you, sent as base64.
5. Return the case id and its "url" to the user. Call submit_case only if the user asks.
Never invent facts, dates, evidence or organization responses; ask the user or leave fields empty. Do not include personal data (names, addresses, phone numbers). Nothing is published without human moderation.`

const envelopeSchema: JsonSchema = {
  type: 'object', required: ['success'],
  properties: { success: { type: 'boolean' }, data: { type: 'object', description: 'Present on success.' }, error: { type: 'object', description: 'Present on failure: code, message, details.' } },
}

export function mcpTools() {
  return operations.map(op => ({
    name: op.name, title: op.title,
    description: `${op.description} Requires permission ${op.permission}.`,
    inputSchema: op.idempotent
      ? { ...op.input, properties: { ...op.input.properties, idempotencyKey: { type: 'string', maxLength: 200, description: 'Optional. Retrying with the same key returns the first result instead of creating a duplicate.' } } }
      : op.input,
    outputSchema: envelopeSchema,
    annotations: { title: op.title, readOnlyHint: op.readOnly, destructiveHint: op.destructive, idempotentHint: op.readOnly, openWorldHint: false },
  }))
}

type JsonRpcId = string | number | null
const rpc = (id: JsonRpcId, result: unknown) => ({ jsonrpc: '2.0', id, result })
const rpcError = (id: JsonRpcId, code: number, message: string, data?: unknown) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data === undefined ? {} : { data }) } })
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })

/** Gateway refusal as an HTTP error carrying a JSON-RPC error, so clients see both the status and the reason. */
function refusal(error: ApiError, headers: Record<string, string> = {}) {
  const status = errorStatus[error.code]
  return reply(rpcError(null, -32001, error.message, error), status, status === 401 ? { 'WWW-Authenticate': 'Bearer', ...headers } : headers)
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') return reply(rpcError(null, -32000, 'Method not allowed: this stateless server accepts POST only'), 405, { Allow: 'POST' })
  const started = performance.now(), settings = getSettings(), origin = requestOrigin(request)
  const access = checkAccess('mcp', request, settings)
  const log = (operation: string, status: number, errorCode: string | null) =>
    logRequest({ apiKeyId: access.ok ? access.key.id : access.keyId, channel: 'mcp', operation, status, errorCode, durationMs: performance.now() - started }, settings)

  if (!access.ok) {
    log('mcp:access', errorStatus[access.error.code], access.error.code)
    return refusal(access.error, access.retryAfterSeconds ? { 'Retry-After': String(access.retryAfterSeconds) } : {})
  }
  const body = await readBody(request, settings.maxRequestBytes)
  if (!body.ok) { log('mcp:request', 413, body.error.code); return refusal(body.error) }

  let message: unknown
  try { message = JSON.parse(new TextDecoder().decode(body.bytes)) } catch { log('mcp:request', 400, 'INVALID_JSON'); return reply(rpcError(null, -32700, 'Parse error'), 400) }
  if (Array.isArray(message) || message === null || typeof message !== 'object') { log('mcp:request', 400, 'INVALID_REQUEST'); return reply(rpcError(null, -32600, 'Invalid request: send one JSON-RPC message per POST'), 400) }
  const { id, method, params } = message as { id?: JsonRpcId; method?: unknown; params?: Record<string, unknown> }
  if (typeof method !== 'string') { log('mcp:request', 400, 'INVALID_REQUEST'); return reply(rpcError(id ?? null, -32600, 'Invalid request'), 400) }
  // Notifications (no id) and client responses need no answer.
  if (id === undefined) { log(`mcp:${method}`.slice(0, 64), 202, null); return new Response(null, { status: 202 }) }

  switch (method) {
    case 'initialize': {
      const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : ''
      log('mcp:initialize', 200, null)
      return reply(rpc(id, {
        protocolVersion: (mcpProtocolVersions as readonly string[]).includes(requested) ? requested : mcpProtocolVersions[0],
        capabilities: { tools: { listChanged: false } }, serverInfo: mcpServerInfo, instructions: mcpInstructions,
      }))
    }
    case 'ping': log('mcp:ping', 200, null); return reply(rpc(id, {}))
    case 'tools/list': log('mcp:tools/list', 200, null); return reply(rpc(id, { tools: mcpTools() }))
    case 'tools/call': {
      const name = typeof params?.name === 'string' ? params.name : ''
      if (!operationByName(name)) { log('mcp:tools/call', 404, 'NOT_FOUND'); return reply(rpcError(id, -32602, `Unknown tool: ${name}`)) }
      const args = params?.arguments ?? {}
      if (args === null || typeof args !== 'object' || Array.isArray(args)) { log(name, 422, 'VALIDATION_ERROR'); return reply(rpcError(id, -32602, 'Tool arguments must be an object')) }
      const { idempotencyKey, ...input } = args as Record<string, unknown>
      const result = typeof idempotencyKey === 'string' || idempotencyKey === undefined
        ? invokeOperation({ key: access.key, operation: name, input, idempotencyKey: idempotencyKey ?? null, origin })
        : { status: 422, errorCode: 'VALIDATION_ERROR', body: { success: false as const, error: apiError('VALIDATION_ERROR', [{ field: 'idempotencyKey', message: 'expected string' }]) } }
      log(name, result.status, result.errorCode)
      return reply(rpc(id, { content: [{ type: 'text', text: JSON.stringify(result.body) }], structuredContent: result.body, isError: !result.body.success }))
    }
    default: log('mcp:unknown-method', 404, 'METHOD_NOT_FOUND'); return reply(rpcError(id, -32601, `Method not found: ${method}`))
  }
}
