/**
 * Agent API contract, shared by the REST API, the MCP server, the OpenAPI document and /admin/debug.
 * Pure module: operation catalogue, JSON Schemas, schema validation and resource mapping.
 * The schemas below are the validation source: what is published is exactly what is enforced.
 */

export const apiPermissions = ['cases:read', 'cases:write', 'cases:submit', 'evidence:read', 'evidence:write', 'reference:read'] as const
export type ApiPermission = (typeof apiPermissions)[number]
export const isApiPermission = (value: string): value is ApiPermission => (apiPermissions as readonly string[]).includes(value)
export const permissionDescriptions: Record<ApiPermission, string> = {
  'cases:read': 'Read own cases and their timeline',
  'cases:write': 'Create and update own draft cases and their timeline',
  'cases:submit': 'Submit own cases to moderation',
  'evidence:read': 'List evidence metadata of own cases',
  'evidence:write': 'Upload and remove evidence on own draft cases',
  'reference:read': 'List organizations and categories',
}

// --- Event types -----------------------------------------------------------------

/** API event types and their stored values (the stored values predate the English naming convention). */
export const eventTypes = { fact: 'fait', complaint: 'demarche', response: 'reponse', resolution: 'resolution' } as const
export type EventType = keyof typeof eventTypes
const storedEventTypes = Object.fromEntries(Object.entries(eventTypes).map(([api, stored]) => [stored, api])) as Record<string, EventType>
export const toApiEventType = (stored: string): EventType | null => storedEventTypes[stored] ?? null

// --- JSON Schemas ----------------------------------------------------------------

export type JsonSchema = {
  type?: 'object' | 'string' | 'integer' | 'number' | 'boolean' | 'array' | ('string' | 'number' | 'null')[]
  description?: string; properties?: Record<string, JsonSchema>; required?: string[]; additionalProperties?: boolean
  items?: JsonSchema; maxItems?: number; enum?: readonly string[]; minLength?: number; maxLength?: number; pattern?: string; format?: 'date'
  minimum?: number; maximum?: number; examples?: unknown[]
}

const isoDate: JsonSchema = { type: 'string', format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Calendar date, YYYY-MM-DD.' }
const caseId: JsonSchema = { type: 'integer', minimum: 1, description: 'Case identifier, as returned by create_case or search_cases.' }

export const eventInputSchema: JsonSchema = {
  type: 'object', additionalProperties: false, required: ['type', 'date', 'description'],
  properties: {
    type: { type: 'string', enum: Object.keys(eventTypes), description: 'fact: something that happened; complaint: a step taken by the user (claim, complaint, call); response: an answer from the organization; resolution: the issue was resolved.' },
    date: isoDate,
    description: { type: 'string', minLength: 1, maxLength: 5000, description: 'What happened, as told by the user. Private: never published.' },
  },
}

const caseProperties: Record<string, JsonSchema> = {
  title: { type: 'string', maxLength: 200, description: 'Short factual title.' },
  description: { type: 'string', maxLength: 20000, description: 'The account, as told by the user. Separate paragraphs with a blank line. No personal data (names, addresses, phone numbers).' },
  organization: { type: 'string', maxLength: 200, description: 'Organization concerned. Prefer an exact name from list_organizations.' },
  category: { type: 'string', maxLength: 100, description: 'Malfunction category. Prefer an exact name from list_categories.' },
  incidentDate: { type: ['string', 'null'], format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Date of the incident, YYYY-MM-DD. Omit if unknown: never guess.' },
  location: {
    type: 'object', additionalProperties: false, description: 'Approximate location: a city, never a personal address.',
    properties: {
      city: { type: 'string', maxLength: 120 },
      latitude: { type: ['number', 'null'], minimum: -90, maximum: 90, description: 'City-level latitude; set with longitude, or neither.' },
      longitude: { type: ['number', 'null'], minimum: -180, maximum: 180, description: 'City-level longitude; set with latitude, or neither.' },
    },
  },
}

export const caseCreateSchema: JsonSchema = {
  type: 'object', additionalProperties: false, description: 'All fields are optional: an incomplete case is saved as a draft.',
  properties: { ...caseProperties, events: { type: 'array', maxItems: 100, items: eventInputSchema, description: 'Initial timeline, in any order.' } },
}
export const casePatchSchema: JsonSchema = { type: 'object', additionalProperties: false, description: 'Only the given fields change.', properties: caseProperties }
export const evidenceInputSchema: JsonSchema = {
  type: 'object', additionalProperties: false, required: ['fileName', 'mimeType', 'contentBase64'],
  properties: {
    fileName: { type: 'string', minLength: 1, maxLength: 200 },
    mimeType: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
    contentBase64: { type: 'string', minLength: 1, pattern: '^[A-Za-z0-9+/]*={0,2}$', description: 'File content, standard base64. The content must match mimeType. Only files the user explicitly provided.' },
  },
}
const searchSchema: JsonSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    query: { type: 'string', maxLength: 200, description: 'Text found in the title, description or organization.' },
    status: { type: 'string', enum: ['draft', 'private', 'submitted', 'published', 'rejected'], description: 'private: declaration finalized in the web UI, not yet submitted.' },
    limit: { type: 'integer', minimum: 1, maximum: 200 },
  },
}
const referenceSearchSchema: JsonSchema = { type: 'object', additionalProperties: false, properties: { query: { type: 'string', maxLength: 200, description: 'Accent- and case-insensitive substring.' } } }

const withIds = (ids: Record<string, JsonSchema>, base: JsonSchema = { type: 'object', additionalProperties: false, properties: {} }): JsonSchema =>
  ({ ...base, properties: { ...ids, ...base.properties }, required: [...Object.keys(ids), ...(base.required ?? [])] })

// --- Operations -------------------------------------------------------------------

export type OperationName =
  | 'create_case' | 'search_cases' | 'get_case' | 'update_case' | 'submit_case'
  | 'list_evidence' | 'add_evidence' | 'remove_evidence' | 'list_events' | 'add_event' | 'remove_event'
  | 'list_organizations' | 'list_categories'

export type Operation = {
  name: OperationName; title: string; description: string; permission: ApiPermission
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string
  /** Full input: path parameters, query or body fields. */
  input: JsonSchema
  /** Accepts an idempotency key (REST `Idempotency-Key` header, MCP `idempotencyKey` argument). */
  idempotent: boolean
  readOnly: boolean; destructive: boolean
}

export const operations: Operation[] = [
  { name: 'list_organizations', title: 'List organizations', method: 'GET', path: '/organizations', permission: 'reference:read', input: referenceSearchSchema, idempotent: false, readOnly: true, destructive: false,
    description: 'List known organizations, optionally filtered. Use it to find the exact name of the organization concerned before creating a case.' },
  { name: 'list_categories', title: 'List categories', method: 'GET', path: '/categories', permission: 'reference:read', input: referenceSearchSchema, idempotent: false, readOnly: true, destructive: false,
    description: 'List malfunction categories, optionally filtered. Use an existing category when one fits.' },
  { name: 'create_case', title: 'Create a case', method: 'POST', path: '/cases', permission: 'cases:write', input: caseCreateSchema, idempotent: true, readOnly: false, destructive: false,
    description: 'Create a private draft case for the key owner, optionally with its timeline, in a single call. Use only facts the user stated: never invent facts, dates, evidence or organization responses. Missing information is fine: the draft is saved and `missingFields` lists what is required before submission. Never publishes anything. Returns the case id and its URL in the user\'s personal space.' },
  { name: 'search_cases', title: 'Search own cases', method: 'GET', path: '/cases', permission: 'cases:read', input: searchSchema, idempotent: false, readOnly: true, destructive: false,
    description: 'List the key owner\'s cases, most recent first, optionally filtered by text or status. Other users\' cases are never returned.' },
  { name: 'get_case', title: 'Get a case', method: 'GET', path: '/cases/{caseId}', permission: 'cases:read', input: withIds({ caseId }), idempotent: false, readOnly: true, destructive: false,
    description: 'Get one of the key owner\'s cases with its timeline and the fields still missing for submission.' },
  { name: 'update_case', title: 'Update a case', method: 'PATCH', path: '/cases/{caseId}', permission: 'cases:write', input: withIds({ caseId }, casePatchSchema), idempotent: false, readOnly: false, destructive: false,
    description: 'Update fields of a draft or rejected case. Only the given fields change. Submitted and published cases cannot be changed.' },
  { name: 'submit_case', title: 'Submit a case to moderation', method: 'POST', path: '/cases/{caseId}/submit', permission: 'cases:submit', input: withIds({ caseId }), idempotent: false, readOnly: false, destructive: false,
    description: 'Send a complete case to human moderation. Only do this when the user explicitly asks. Fails with INCOMPLETE_CASE and the missing fields otherwise. Publication is always decided by a moderator.' },
  { name: 'list_evidence', title: 'List evidence', method: 'GET', path: '/cases/{caseId}/evidence', permission: 'evidence:read', input: withIds({ caseId }), idempotent: false, readOnly: true, destructive: false,
    description: 'List evidence metadata (name, type, size) of a case. File contents are never returned through the API.' },
  { name: 'add_evidence', title: 'Add evidence', method: 'POST', path: '/cases/{caseId}/evidence', permission: 'evidence:write', input: withIds({ caseId }, evidenceInputSchema), idempotent: true, readOnly: false, destructive: false,
    description: 'Attach a file the user explicitly provided (PNG, JPEG, WebP, PDF, plain text or .docx), sent as base64. The server checks that the content matches the type. Evidence is private: never published.' },
  { name: 'remove_evidence', title: 'Remove evidence', method: 'DELETE', path: '/cases/{caseId}/evidence/{evidenceId}', permission: 'evidence:write', input: withIds({ caseId, evidenceId: { type: 'integer', minimum: 1 } }), idempotent: false, readOnly: false, destructive: true,
    description: 'Remove an evidence file from a draft or rejected case.' },
  { name: 'list_events', title: 'List timeline events', method: 'GET', path: '/cases/{caseId}/events', permission: 'cases:read', input: withIds({ caseId }), idempotent: false, readOnly: true, destructive: false,
    description: 'List the timeline of a case in chronological order.' },
  { name: 'add_event', title: 'Add a timeline event', method: 'POST', path: '/cases/{caseId}/events', permission: 'cases:write', input: withIds({ caseId }, eventInputSchema), idempotent: true, readOnly: false, destructive: false,
    description: 'Add a dated event to the timeline of a draft or rejected case: a fact, a complaint by the user, a response from the organization or a resolution. Never invent organization responses.' },
  { name: 'remove_event', title: 'Remove a timeline event', method: 'DELETE', path: '/cases/{caseId}/events/{eventId}', permission: 'cases:write', input: withIds({ caseId, eventId: { type: 'integer', minimum: 1 } }), idempotent: false, readOnly: false, destructive: true,
    description: 'Remove an event from the timeline of a draft or rejected case.' },
]
export const operationByName = (name: string) => operations.find(op => op.name === name)

// --- Validation -------------------------------------------------------------------

export type ValidationIssue = { field: string; message: string }

/** Validates a value against the subset of JSON Schema used above. Returns every issue found. */
export function validate(schema: JsonSchema, value: unknown, path = ''): ValidationIssue[] {
  const at = path || '(root)'
  const types = schema.type === undefined ? [] : Array.isArray(schema.type) ? schema.type : [schema.type]
  const typeOf = (v: unknown) => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
  if (types.length) {
    const actual = typeOf(value)
    const matches = types.some(t => t === actual || (t === 'number' && actual === 'integer'))
    if (!matches || (actual === 'number' && !Number.isFinite(value))) return [{ field: at, message: `expected ${types.join(' or ')}` }]
  }
  if (value === null) return []
  const issues: ValidationIssue[] = []
  if (typeof value === 'string') {
    if (schema.enum && !schema.enum.includes(value)) issues.push({ field: at, message: `must be one of: ${schema.enum.join(', ')}` })
    if (schema.minLength !== undefined && value.trim().length < schema.minLength) issues.push({ field: at, message: 'must not be empty' })
    if (schema.maxLength !== undefined && value.length > schema.maxLength) issues.push({ field: at, message: `must be at most ${schema.maxLength} characters` })
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) issues.push({ field: at, message: schema.format === 'date' ? 'must be a date formatted YYYY-MM-DD' : 'has an invalid format' })
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) issues.push({ field: at, message: `must be at least ${schema.minimum}` })
    if (schema.maximum !== undefined && value > schema.maximum) issues.push({ field: at, message: `must be at most ${schema.maximum}` })
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) issues.push({ field: at, message: `must contain at most ${schema.maxItems} items` })
    if (schema.items) value.forEach((item, i) => issues.push(...validate(schema.items as JsonSchema, item, `${path}[${i}]`)))
  }
  if (typeOf(value) === 'object' && schema.properties) {
    const object = value as Record<string, unknown>
    for (const key of schema.required ?? []) if (object[key] === undefined) issues.push({ field: path ? `${path}.${key}` : key, message: 'is required' })
    for (const [key, child] of Object.entries(object)) {
      const childSchema = schema.properties[key]
      const childPath = path ? `${path}.${key}` : key
      if (!childSchema) { if (schema.additionalProperties === false) issues.push({ field: childPath, message: 'is not a known field' }) }
      else if (child !== undefined) issues.push(...validate(childSchema, child, childPath))
    }
  }
  return issues
}

// --- Mapping between the API and the case service ----------------------------------

/** Service field names (persistence naming) to API field paths. */
const apiFieldNames: Record<string, string> = { organisation: 'organization', incident_date: 'incidentDate', city: 'location.city', latitude: 'location.latitude', longitude: 'location.longitude', kind: 'type' }
export const toApiField = (field: string | undefined) => field ? field.replace(/[a-z_]+$/, name => apiFieldNames[name] ?? name) : '(root)'

export type CaseInput = { title?: string; description?: string; organization?: string; category?: string; incidentDate?: string | null; location?: { city?: string; latitude?: number | null; longitude?: number | null } }
type CaseFields = Partial<Record<'title' | 'description' | 'organisation' | 'category' | 'incident_date' | 'city' | 'latitude' | 'longitude', string>>

/** Converts validated API case fields into service fields. Absent fields are left out, so updates keep them. */
export function toCaseFields(input: CaseInput): CaseFields {
  const fields: CaseFields = {}
  const set = (key: keyof CaseFields, value: string | number | null | undefined) => { if (value !== undefined) fields[key] = value === null ? '' : String(value) }
  set('title', input.title); set('description', input.description); set('organisation', input.organization); set('category', input.category); set('incident_date', input.incidentDate)
  set('city', input.location?.city); set('latitude', input.location?.latitude); set('longitude', input.location?.longitude)
  return fields
}

export type EventInput = { type: EventType; date: string; description: string }
export const toEventFields = (event: EventInput) => ({ date: event.date, kind: eventTypes[event.type], description: event.description })

export type CaseRow = { id: number; title: string; description: string; organisation: string; category: string; incident_date: string; city: string; latitude: number | null; longitude: number | null; status: string; moderation_note: string; published_at: string | null; created_at: string }
export type EventRow = { id: number; date: string; kind: string; description: string }
export type EvidenceRow = { id: number; name: string; mime: string; size: number; kind?: string; url?: string; visibility?: string }

const requiredApiFields = [['title', 'title'], ['description', 'description'], ['organisation', 'organization'], ['category', 'category'], ['incident_date', 'incidentDate']] as const
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Case resource returned to agents. `url` opens the case in the owner's personal space. */
export function toCaseResource(row: CaseRow, origin: string) {
  return {
    id: row.id, status: row.status, title: row.title, description: row.description, organization: row.organisation, category: row.category,
    incidentDate: row.incident_date || null, location: { city: row.city || null, latitude: row.latitude, longitude: row.longitude },
    missingFields: requiredApiFields.filter(([key]) => !row[key].trim()).map(([, name]) => name),
    moderationNote: row.moderation_note || null, createdAt: row.created_at, publishedAt: row.published_at,
    url: `${origin}/mes-dossiers/${row.id}`, publicUrl: row.status === 'published' ? `${origin}/dossiers/${row.id}-${slug(row.title)}` : null,
  }
}
export const toEventResource = (event: EventRow) => ({ id: event.id, type: toApiEventType(event.kind), date: event.date, description: event.description })
export const toEvidenceResource = (file: EvidenceRow) => ({ id: file.id, kind: file.kind ?? 'file', fileName: file.name, mimeType: file.mime, sizeBytes: file.size, url: file.url || null, visibility: file.visibility ?? 'private' })

// --- Errors -----------------------------------------------------------------------

export type ApiErrorCode =
  | 'VALIDATION_ERROR' | 'INVALID_JSON' | 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_TRANSITION' | 'INCOMPLETE_CASE' | 'UNSUPPORTED_FILE' | 'FILE_TOO_LARGE'
  | 'UNAUTHORIZED' | 'INVALID_API_KEY' | 'API_KEY_REVOKED' | 'API_KEY_EXPIRED' | 'INSUFFICIENT_PERMISSION' | 'RATE_LIMITED' | 'PAYLOAD_TOO_LARGE'
  | 'SERVICE_DISABLED' | 'IDEMPOTENCY_CONFLICT' | 'CONFLICT' | 'FORBIDDEN_ORIGIN' | 'METHOD_NOT_ALLOWED' | 'INTERNAL_ERROR'

export const errorStatus: Record<ApiErrorCode, number> = {
  VALIDATION_ERROR: 422, INVALID_JSON: 400, NOT_FOUND: 404, FORBIDDEN: 403, INVALID_TRANSITION: 409, INCOMPLETE_CASE: 422, UNSUPPORTED_FILE: 415, FILE_TOO_LARGE: 413,
  UNAUTHORIZED: 401, INVALID_API_KEY: 401, API_KEY_REVOKED: 401, API_KEY_EXPIRED: 401, INSUFFICIENT_PERMISSION: 403, RATE_LIMITED: 429, PAYLOAD_TOO_LARGE: 413,
  SERVICE_DISABLED: 503, IDEMPOTENCY_CONFLICT: 409, CONFLICT: 409, FORBIDDEN_ORIGIN: 403, METHOD_NOT_ALLOWED: 405, INTERNAL_ERROR: 500,
}

/** English messages for agents. Business details keep the UI message of the service when there is one. */
export const errorMessages: Record<ApiErrorCode, string> = {
  VALIDATION_ERROR: 'Invalid input', INVALID_JSON: 'Request body is not valid JSON', NOT_FOUND: 'Not found', FORBIDDEN: 'Forbidden',
  INVALID_TRANSITION: 'Operation not allowed in the current case status', INCOMPLETE_CASE: 'Case is incomplete', UNSUPPORTED_FILE: 'Unsupported file type or content does not match its type',
  FILE_TOO_LARGE: 'File is empty or too large', UNAUTHORIZED: 'Missing API key: send Authorization: Bearer <key>', INVALID_API_KEY: 'Invalid API key',
  API_KEY_REVOKED: 'API key revoked', API_KEY_EXPIRED: 'API key expired', INSUFFICIENT_PERMISSION: 'API key lacks the required permission', RATE_LIMITED: 'Too many requests',
  PAYLOAD_TOO_LARGE: 'Request body too large', SERVICE_DISABLED: 'Service disabled', IDEMPOTENCY_CONFLICT: 'Idempotency key already used with a different request', CONFLICT: 'The case changed since it was read',
  FORBIDDEN_ORIGIN: 'Cross-origin requests are not allowed', METHOD_NOT_ALLOWED: 'Method not allowed', INTERNAL_ERROR: 'Internal error',
}

export type ApiError = { code: ApiErrorCode; message: string; details: ValidationIssue[] }
export const apiError = (code: ApiErrorCode, details: ValidationIssue[] = [], message = errorMessages[code]): ApiError => ({ code, message, details })
