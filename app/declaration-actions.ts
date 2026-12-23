'use server'
import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/server/auth'
import {
  addLink, CaseServiceError, finalizeCase, removeEvidence, setEvidenceVisibility, submitCase, updateCase, type Actor, type CaseErrorDetail, type CaseFields, type EvidenceRecord,
} from '@/lib/server/cases'
import { proposeOrganisation, searchOrganisations, type OrganisationRecord } from '@/lib/server/organisations'
import { searchXAccounts, xSearchUrl, type XSearchResult } from '@/lib/server/x-search'
import { textFieldLimits, type DossierStatus } from '@/lib/dossiers'

/**
 * Server actions of the declaration in steps. They are a trust boundary: every argument comes from the browser
 * and is checked here, then the case and organisation services check authorization and business rules.
 * Business errors are returned, never thrown, so the page can show them in context without losing what was typed.
 */

export type ActionFailure = { ok: false; code: string; message: string; details: CaseErrorDetail[] }
export type ActionResult<T> = ({ ok: true } & T) | ActionFailure
export type OrganisationOption = Pick<OrganisationRecord, 'id' | 'name' | 'status' | 'x_handle' | 'aliases' | 'website'>

const toOption = (o: OrganisationRecord): OrganisationOption => ({ id: o.id, name: o.name, status: o.status, x_handle: o.x_handle, aliases: o.aliases, website: o.website })
const invalidInput: ActionFailure = { ok: false, code: 'VALIDATION_ERROR', message: 'Requête invalide.', details: [] }
const isId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

async function run<T>(operation: (actor: Actor) => T): Promise<ActionResult<T>> {
  const user = await requireUser()
  try {
    return { ok: true, ...operation({ userId: user.id, isAdmin: user.role === 'admin' }) }
  } catch (error) {
    if (error instanceof CaseServiceError) return { ok: false, code: error.code, message: error.message, details: error.details }
    throw error
  }
}

/** Keeps only known fields, as strings or lists of strings. */
function caseFields(input: unknown): CaseFields | null {
  if (typeof input !== 'object' || input === null) return null
  const source = input as Record<string, unknown>, fields: Record<string, string | string[]> = {}
  for (const key of [...Object.keys(textFieldLimits), 'latitude', 'longitude', 'organisation_id']) {
    const value = source[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value.length > 20000) return null
    fields[key] = value
  }
  for (const key of ['keywords', 'consequences']) {
    const value = source[key]
    if (value === undefined) continue
    if (!Array.isArray(value) || value.length > 100 || !value.every(item => typeof item === 'string')) return null
    fields[key] = value
  }
  return fields as CaseFields
}

/**
 * Autosave. `revision` is the revision the browser last saw: a save based on an older one is refused (CONFLICT)
 * rather than overwriting changes made in another tab. `null` overwrites on purpose, after the user chose to.
 */
export async function saveDraft(caseId: number, revision: number | null, input: unknown): Promise<ActionResult<{ revision: number }>> {
  const fields = caseFields(input)
  if (!isId(caseId) || (revision !== null && !Number.isSafeInteger(revision)) || !fields) return invalidInput
  return run(actor => ({ revision: updateCase(actor, caseId, fields, revision === null ? {} : { expectedRevision: revision }).revision }))
}

/** Finalizes the declaration into a private dossier. Never submits, publishes or contacts anyone. */
export async function finalizeDeclaration(caseId: number): Promise<ActionResult<{ status: DossierStatus; revision: number }>> {
  if (!isId(caseId)) return invalidInput
  const result = await run(actor => { const row = finalizeCase(actor, caseId); return { status: row.status, revision: row.revision } })
  if (result.ok) revalidatePath('/mes-dossiers')
  return result
}

/** Sends the stored version of the dossier to moderation: the page saves pending changes first. Never publishes. */
export async function submitDeclaration(caseId: number): Promise<ActionResult<{ status: DossierStatus }>> {
  if (!isId(caseId)) return invalidInput
  const result = await run(actor => ({ status: submitCase(actor, caseId).status }))
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

export async function findOrganisations(query: unknown): Promise<OrganisationOption[]> {
  await requireUser()
  return typeof query === 'string' && query.length <= 200 ? searchOrganisations(query).map(toOption) : []
}

export async function createProvisionalOrganisation(name: unknown, xHandle: unknown): Promise<ActionResult<{ organisation: OrganisationOption; created: boolean }>> {
  if (typeof name !== 'string' || typeof xHandle !== 'string' || name.length > 500 || xHandle.length > 100) return invalidInput
  return run(actor => { const result = proposeOrganisation(actor, { name, xHandle }); return { organisation: toOption(result.organisation), created: result.created } })
}

/** X search for an unknown organisation. Unavailable X is a normal answer, with a manual fallback link. */
export async function searchOnX(query: unknown): Promise<XSearchResult & { fallbackUrl: string }> {
  await requireUser()
  const q = typeof query === 'string' ? query.slice(0, 200) : ''
  return { ...await searchXAccounts(q), fallbackUrl: xSearchUrl(q) }
}

export async function changeEvidenceVisibility(caseId: number, evidenceId: number, visibility: unknown): Promise<ActionResult<{ evidence: EvidenceRecord }>> {
  if (!isId(caseId) || !isId(evidenceId) || (visibility !== 'private' && visibility !== 'public')) return invalidInput
  return run(actor => ({ evidence: setEvidenceVisibility(actor, caseId, evidenceId, visibility) }))
}

export async function deleteEvidence(caseId: number, evidenceId: number): Promise<ActionResult<{ removed: number }>> {
  if (!isId(caseId) || !isId(evidenceId)) return invalidInput
  return run(actor => { removeEvidence(actor, caseId, evidenceId); return { removed: evidenceId } })
}

export async function addEvidenceLink(caseId: number, url: unknown, name: unknown): Promise<ActionResult<{ evidence: EvidenceRecord }>> {
  if (!isId(caseId) || typeof url !== 'string' || typeof name !== 'string' || name.length > 500) return invalidInput
  return run(actor => ({ evidence: addLink(actor, caseId, { url, name }) }))
}
