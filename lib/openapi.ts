import { apiPermissions, errorStatus, operations, permissionDescriptions, type JsonSchema } from '@/lib/agent-api'

/** OpenAPI 3.1 document of the REST API, generated from the operation catalogue. */

const envelope = (data: Record<string, unknown>) => ({
  type: 'object', required: ['success', 'data'], properties: { success: { const: true }, data },
})
const errorEnvelope = {
  type: 'object', required: ['success', 'error'],
  properties: {
    success: { const: false },
    error: {
      type: 'object', required: ['code', 'message', 'details'],
      properties: {
        code: { type: 'string', enum: Object.keys(errorStatus) },
        message: { type: 'string' },
        details: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } } },
      },
    },
  },
}

const caseResource = {
  type: 'object',
  properties: {
    id: { type: 'integer' }, status: { type: 'string', enum: ['draft', 'private', 'submitted', 'published', 'rejected'] },
    title: { type: 'string' }, description: { type: 'string' }, organization: { type: 'string' }, category: { type: 'string' },
    incidentDate: { type: ['string', 'null'], format: 'date' },
    location: { type: 'object', properties: { city: { type: ['string', 'null'] }, latitude: { type: ['number', 'null'] }, longitude: { type: ['number', 'null'] } } },
    missingFields: { type: 'array', items: { type: 'string' }, description: 'Fields required before submission.' },
    moderationNote: { type: ['string', 'null'], description: 'Reason given by moderation when a case is rejected.' },
    createdAt: { type: 'string' }, publishedAt: { type: ['string', 'null'] },
    url: { type: 'string', description: 'The case in the owner\'s personal space (requires a browser session).' },
    publicUrl: { type: ['string', 'null'] },
  },
}
const eventResource = { type: 'object', properties: { id: { type: 'integer' }, type: { type: 'string', enum: ['fact', 'complaint', 'response', 'resolution'] }, date: { type: 'string', format: 'date' }, description: { type: 'string' } } }
const evidenceResource = { type: 'object', properties: { id: { type: 'integer' }, kind: { type: 'string', enum: ['file', 'link'] }, fileName: { type: 'string' }, mimeType: { type: 'string' }, sizeBytes: { type: 'integer' }, url: { type: ['string', 'null'], description: 'Target of a link; null for a file.' }, visibility: { type: 'string', enum: ['private', 'public'], description: 'Private by default; only the owner can make an item public, from the web UI.' } } }

const responses: Record<string, Record<string, unknown>> = {
  list_organizations: { organizations: { type: 'array', items: { type: 'string' } } },
  list_categories: { categories: { type: 'array', items: { type: 'string' } } },
  create_case: { case: caseResource, events: { type: 'array', items: eventResource } },
  search_cases: { cases: { type: 'array', items: caseResource } },
  get_case: { case: caseResource, events: { type: 'array', items: eventResource } },
  update_case: { case: caseResource },
  submit_case: { case: caseResource },
  list_evidence: { evidence: { type: 'array', items: evidenceResource } },
  add_evidence: { evidence: evidenceResource },
  remove_evidence: { removed: { type: 'boolean' }, id: { type: 'integer' } },
  list_events: { events: { type: 'array', items: eventResource } },
  add_event: { event: eventResource },
  remove_event: { removed: { type: 'boolean' }, id: { type: 'integer' } },
}

export function buildOpenApiDocument(origin: string) {
  const paths: Record<string, Record<string, unknown>> = {
    '/health': { get: { operationId: 'health', summary: 'Service status', security: [], tags: ['health'], responses: { 200: { description: 'Status of the database and of each service' } } } },
  }
  for (const op of operations) {
    const pathParams = [...op.path.matchAll(/\{(\w+)\}/g)].map(m => m[1] ?? '')
    const properties = Object.fromEntries(Object.entries(op.input.properties ?? {}).filter(([name]) => !pathParams.includes(name)))
    const bodyRequired = (op.input.required ?? []).filter(name => !pathParams.includes(name))
    const parameters: unknown[] = pathParams.map(name => ({ name, in: 'path', required: true, schema: op.input.properties?.[name] }))
    const hasBody = op.method === 'POST' || op.method === 'PATCH'
    if (!hasBody) for (const [name, s] of Object.entries(properties)) parameters.push({ name, in: 'query', required: false, schema: s })
    if (op.idempotent) parameters.push({ name: 'Idempotency-Key', in: 'header', required: false, description: 'Replays the stored response of an identical request made with the same key within 24 hours.', schema: { type: 'string', maxLength: 200 } })
    // OpenAPI 3.1 uses JSON Schema 2020-12: the operation schemas are reused as is.
    const body: JsonSchema = { ...op.input, properties, required: bodyRequired.length ? bodyRequired : undefined }
    const okStatus = op.method === 'POST' && op.name !== 'submit_case' ? 201 : 200
    paths[op.path] = {
      ...paths[op.path],
      [op.method.toLowerCase()]: {
        operationId: op.name, summary: op.title, description: `${op.description}\n\nRequired permission: \`${op.permission}\`.`, tags: [op.path.split('/')[1]],
        parameters,
        ...(hasBody ? { requestBody: { required: op.name !== 'create_case' && op.name !== 'submit_case', content: {
          'application/json': { schema: body },
          ...(op.name === 'add_evidence' ? { 'multipart/form-data': { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } } } : {}),
        } } } : {}),
        responses: {
          [okStatus]: { description: 'Success', content: { 'application/json': { schema: envelope({ type: 'object', properties: responses[op.name] }) } } },
          default: { description: 'Error', content: { 'application/json': { schema: errorEnvelope } } },
        },
      },
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'FuckLog Agent API', version: '1.0.0',
      description: 'Create and complete cases on behalf of a contributor. Every key acts as its owner, within its permissions; nothing is ever published without human moderation. Test data only.',
    },
    servers: [{ url: `${origin}/api/v1` }],
    security: [{ apiKey: [] }],
    components: {
      securitySchemes: { apiKey: { type: 'http', scheme: 'bearer', description: `API key created in /admin/debug. Permissions: ${apiPermissions.map(p => `${p} (${permissionDescriptions[p]})`).join('; ')}.` } },
    },
    paths,
  }
}
