import 'server-only'
import {
  apiError, errorStatus, operationByName, toApiField, toCaseFields, toCaseResource, toEventFields, toEventResource, toEvidenceResource, validate,
  type ApiError, type CaseInput, type EventInput, type Operation, type ValidationIssue,
} from '@/lib/agent-api'
import {
  addEvent, addEvidence, CaseServiceError, createCase, getCase, listCategories, listEvents, listEvidence, listOrganizations, missingForCase, removeEvent, removeEvidence,
  searchOwnCases, submitCase, updateCase, type Actor, type CaseErrorDetail, type CaseRecord,
} from './cases'
import { claimIdempotencyKey, completeIdempotencyKey, getSettings, requestHash, validIdempotencyKey, type AuthenticatedKey } from './agent-gateway'

/**
 * Executes agent operations on top of the case service, for both REST and MCP.
 * Agents act as the key owner without moderation rights, whatever the owner's role.
 */

export type Envelope = { success: true; data: unknown } | { success: false; error: ApiError }
export type OperationResult = { status: number; body: Envelope; errorCode: string | null }

const success = (data: unknown, status = 200): OperationResult => ({ status, body: { success: true, data }, errorCode: null })
export const failure = (error: ApiError): OperationResult => ({ status: errorStatus[error.code], body: { success: false, error }, errorCode: error.code })

/** English explanations of service validation failures, by service field. */
const fieldMessages: Record<string, string> = {
  incident_date: 'must be a valid calendar date (YYYY-MM-DD)', date: 'must be a valid calendar date (YYYY-MM-DD)',
  latitude: 'latitude and longitude must be set together and within range', longitude: 'latitude and longitude must be set together and within range',
  kind: 'unknown event type', description: 'must not be empty and at most 5000 characters', note: 'is required',
}
const toIssue = (detail: CaseErrorDetail): ValidationIssue => {
  const field = detail.field?.replace(/^.*\./, '') ?? ''
  if (detail.message === 'rejected') return { field: toApiField(detail.field), message: 'was rejected by the administration: choose another one' }
  return { field: toApiField(detail.field), message: detail.message === 'required' ? 'is required' : fieldMessages[field] ?? 'is invalid or too long' }
}
function serviceFailure(error: CaseServiceError): OperationResult {
  return failure(apiError(error.code, error.details.map(toIssue)))
}

type Input = Record<string, unknown>
const num = (input: Input, key: string) => input[key] as number
/** Case fields of an input, without the path parameter and the initial timeline. */
const casePayload = (input: Input): CaseInput => Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'caseId' && key !== 'events')) as CaseInput

function run(op: Operation, input: Input, actor: Actor, origin: string): OperationResult {
  const resource = (row: CaseRecord) => toCaseResource(row, origin, missingForCase(row))
  switch (op.name) {
    case 'list_organizations': return success({ organizations: listOrganizations(input.query as string | undefined) })
    case 'list_categories': return success({ categories: listCategories(input.query as string | undefined) })
    case 'create_case': {
      const events = ((input.events ?? []) as EventInput[]).map(toEventFields)
      const created = createCase(actor, toCaseFields(casePayload(input)), events)
      return success({ case: resource(created), events: listEvents(actor, created.id).map(toEventResource) }, 201)
    }
    case 'search_cases': return success({ cases: searchOwnCases(actor, { query: input.query as string | undefined, status: input.status as never, limit: input.limit as number | undefined }).map(resource) })
    case 'get_case': {
      const row = getCase(actor, num(input, 'caseId'))
      return success({ case: resource(row), events: listEvents(actor, row.id).map(toEventResource) })
    }
    case 'update_case': return success({ case: resource(updateCase(actor, num(input, 'caseId'), toCaseFields(casePayload(input)))) })
    case 'submit_case': return success({ case: resource(submitCase(actor, num(input, 'caseId'))) })
    case 'list_evidence': return success({ evidence: listEvidence(actor, num(input, 'caseId')).map(toEvidenceResource) })
    case 'add_evidence': {
      const content = new Uint8Array(Buffer.from(input.contentBase64 as string, 'base64'))
      const file = addEvidence(actor, num(input, 'caseId'), { name: input.fileName as string, declaredType: input.mimeType as string, content }, getSettings().maxFileBytes)
      return success({ evidence: toEvidenceResource(file) }, 201)
    }
    case 'remove_evidence': removeEvidence(actor, num(input, 'caseId'), num(input, 'evidenceId')); return success({ removed: true, id: num(input, 'evidenceId') })
    case 'list_events': return success({ events: listEvents(actor, num(input, 'caseId')).map(toEventResource) })
    case 'add_event': return success({ event: toEventResource(addEvent(actor, num(input, 'caseId'), toEventFields(input as unknown as EventInput))) }, 201)
    case 'remove_event': removeEvent(actor, num(input, 'caseId'), num(input, 'eventId')); return success({ removed: true, id: num(input, 'eventId') })
  }
}

export type Invocation = { key: AuthenticatedKey; operation: string; input: unknown; idempotencyKey?: string | null; origin: string }

/** Permission, validation, idempotency and execution of one operation. Never throws for business errors. */
export function invokeOperation({ key, operation, input, idempotencyKey, origin }: Invocation): OperationResult {
  const op = operationByName(operation)
  if (!op) return failure(apiError('NOT_FOUND', [], `Unknown operation: ${operation}`))
  if (!key.permissions.includes(op.permission)) return failure(apiError('INSUFFICIENT_PERMISSION', [{ field: '(root)', message: `requires ${op.permission}` }]))
  const issues = validate(op.input, input)
  if (issues.length) return failure(apiError('VALIDATION_ERROR', issues))
  const actor: Actor = { userId: key.userId, isAdmin: false }

  if (idempotencyKey !== undefined && idempotencyKey !== null) {
    if (!op.idempotent) return failure(apiError('VALIDATION_ERROR', [{ field: 'idempotencyKey', message: `not supported by ${op.name}` }]))
    if (!validIdempotencyKey(idempotencyKey)) return failure(apiError('VALIDATION_ERROR', [{ field: 'idempotencyKey', message: 'must be 1 to 200 visible ASCII characters' }]))
    const claim = claimIdempotencyKey(key.id, idempotencyKey, op.name, requestHash(op.name, input))
    if (claim.state === 'replay') return { status: claim.status, body: claim.body as Envelope, errorCode: null }
    if (claim.state === 'conflict') return failure(apiError('IDEMPOTENCY_CONFLICT', [], claim.reason))
    const result = execute(op, input as Input, actor, origin)
    completeIdempotencyKey(key.id, idempotencyKey, result.status, result.body)
    return result
  }
  return execute(op, input as Input, actor, origin)
}

function execute(op: Operation, input: Input, actor: Actor, origin: string): OperationResult {
  try {
    return run(op, input, actor, origin)
  } catch (error) {
    if (error instanceof CaseServiceError) return serviceFailure(error)
    console.error(`[agent-gateway] ${op.name} failed`, error instanceof Error ? error.name : 'unknown error')
    return failure(apiError('INTERNAL_ERROR'))
  }
}
