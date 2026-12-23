import 'server-only'
import db, { transaction } from './db'
import {
  adminCanEdit, detectEvidenceType, evidenceLimit, maxEvidenceBytes, missingFields, missingForFinalization, moderationTarget, ownerCanEdit, parseDossierInput, parseEventInput,
  type DossierRawInput, type DossierStatus, type EventKind, type LocationType, type TextField,
} from '@/lib/dossiers'
import { CaseServiceError, type Actor, type CaseErrorDetail } from './errors'
import { findOrganisationByName, getOrganisation, hasRejectedOrganisation } from './organisations'

export { CaseServiceError, type Actor, type CaseErrorCode, type CaseErrorDetail } from './errors'
export { listOrganizations } from './organisations'

/**
 * Case service: the single implementation of case operations, shared by the web UI (server actions),
 * the REST API and the MCP server. Every function checks authorization against the given actor.
 */

export type CaseRecord = Record<Exclude<TextField, 'location_type'>, string> & {
  id: number; owner_id: number; organisation_id: number | null; location_type: LocationType | ''
  latitude: number | null; longitude: number | null; keywords: string[]; consequences: string[]
  status: DossierStatus; moderation_note: string; revision: number; published_at: string | null; created_at: string; updated_at: string
}
export type EventRecord = { id: number; date: string; kind: EventKind; description: string }
export type EvidenceVisibility = 'private' | 'public'
export type EvidenceRecord = { id: number; kind: 'file' | 'link'; name: string; mime: string; size: number; url: string; visibility: EvidenceVisibility; original_id: number | null; created_at: string }

/** Raw case fields, in the persistence naming. Missing keys keep their current value on update. `organisation_id` selects a catalogue entry. */
export type CaseFields = DossierRawInput & { organisation_id?: string }
export type EventFields = { date: string; kind: string; description: string }
/** `originalId`: this file is the anonymised version of that original. `replacesId`: new content for that file, in place. */
export type EvidenceUpload = { name: string; declaredType: string; content: Uint8Array; originalId?: number; replacesId?: number }

const caseColumns = `id,owner_id,title,description,organisation,organisation_id,category,consequences,incident_date,incident_time,location_type,location_name,location_address,
  location_url,location_note,city,latitude,longitude,consequences_detail,expectations,steps_taken,keywords,status,moderation_note,revision,published_at,created_at,updated_at`
/** Row as stored: keyword and consequence lists are JSON text. */
type CaseRow = Omit<CaseRecord, 'keywords' | 'consequences'> & { keywords: string; consequences: string }
function toRecord(row: CaseRow): CaseRecord {
  const list = (value: string) => { try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [] } catch { return [] } }
  return { ...row, keywords: list(row.keywords), consequences: list(row.consequences) }
}

function validateCase(fields: DossierRawInput) {
  const parsed = parseDossierInput(fields)
  if (!parsed.ok) throw new CaseServiceError('VALIDATION_ERROR', parsed.error, [{ field: parsed.field, message: parsed.error }])
  return parsed.value
}
function validateEvent(fields: EventFields) {
  const parsed = parseEventInput(fields)
  if (!parsed.ok) throw new CaseServiceError('VALIDATION_ERROR', parsed.error, [{ field: parsed.field, message: parsed.error }])
  return parsed.value
}

/** Loads a case the actor may read: its owner, or an administrator. Others get NOT_FOUND, never FORBIDDEN, to avoid disclosing existence. */
export function getCase(actor: Actor, caseId: number): CaseRecord {
  const row = Number.isSafeInteger(caseId) && caseId > 0 ? db.prepare(`SELECT ${caseColumns} FROM dossiers WHERE id=?`).get(caseId) as CaseRow | undefined : undefined
  if (!row || (row.owner_id !== actor.userId && !actor.isAdmin)) throw new CaseServiceError('NOT_FOUND', 'Dossier introuvable.')
  return toRecord(row)
}

/** A case its owner may still complete (draft, private or rejected). */
function ownedEditableCase(actor: Actor, caseId: number) {
  const row = getCase(actor, caseId)
  if (row.owner_id !== actor.userId) throw new CaseServiceError('FORBIDDEN', 'Seul le contributeur peut compléter son dossier.')
  if (!ownerCanEdit(row.status)) throw new CaseServiceError('INVALID_TRANSITION', 'Le dossier n’est plus modifiable dans son statut actuel.')
  return row
}

export type CaseSearch = { query?: string; status?: DossierStatus; limit?: number }
/** The actor's own cases, most recent first. */
export function searchOwnCases(actor: Actor, search: CaseSearch = {}): CaseRecord[] {
  const limit = Math.min(Math.max(search.limit ?? 50, 1), 200)
  const query = search.query?.trim() ? `%${search.query.trim().replace(/[\\%_]/g, c => `\\${c}`)}%` : null
  return (db.prepare(`SELECT ${caseColumns} FROM dossiers WHERE owner_id=? AND (? IS NULL OR status=?)
    AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR organisation LIKE ? ESCAPE '\\')
    ORDER BY id DESC LIMIT ?`).all(actor.userId, search.status ?? null, search.status ?? null, query, query, query, query, limit) as CaseRow[]).map(toRecord)
}

const writableColumns = ['title', 'description', 'organisation', 'organisation_id', 'category', 'consequences', 'incident_date', 'incident_time', 'location_type', 'location_name',
  'location_address', 'location_url', 'location_note', 'city', 'latitude', 'longitude', 'consequences_detail', 'expectations', 'steps_taken', 'keywords'] as const
type Writable = Record<(typeof writableColumns)[number], string | number | null>

/**
 * Validates fields merged over the current values and resolves the organisation:
 * `organisation_id` selects a catalogue entry (its name is copied); a free-text `organisation` (agents) is linked when it matches the catalogue.
 */
function prepareCase(fields: CaseFields, current: CaseRecord | null): Writable {
  const base: DossierRawInput = current ? {
    ...Object.fromEntries(Object.entries(current).filter(([, v]) => typeof v === 'string')),
    latitude: current.latitude === null ? '' : String(current.latitude), longitude: current.longitude === null ? '' : String(current.longitude),
    keywords: current.keywords, consequences: current.consequences,
  } : {}
  const value = validateCase({ ...base, ...fields })
  let organisationId = current?.organisation_id ?? null
  if (fields.organisation_id === '' && organisationId === null) {
    // The web declaration sends every field on each save: no entry was linked and none is chosen, so a name written by an agent or a moderator stays.
    value.organisation = current?.organisation ?? ''
  } else if (fields.organisation_id !== undefined) {
    const id = Number(fields.organisation_id)
    const organisation = fields.organisation_id === '' ? null : getOrganisation(id)
    if (fields.organisation_id !== '' && (!organisation || (organisation.status === 'rejected' && id !== current?.organisation_id))) {
      throw new CaseServiceError('VALIDATION_ERROR', 'Cet organisme n’est pas disponible : choisissez-en un autre.', [{ field: 'organisation_id', message: 'unknown' }])
    }
    organisationId = organisation?.id ?? null
    value.organisation = organisation?.name ?? ''
  } else if (fields.organisation !== undefined && value.organisation !== current?.organisation) {
    organisationId = findOrganisationByName(value.organisation)?.id ?? null
  }
  // Consequences come from the administrable list; values already on the dossier stay even if since removed from the list.
  const offered = new Set((db.prepare('SELECT name FROM consequences').all() as { name: string }[]).map(r => r.name))
  const consequences = value.consequences.filter(c => offered.has(c) || current?.consequences.includes(c))
  return { ...value, organisation_id: organisationId, keywords: JSON.stringify(value.keywords), consequences: JSON.stringify(consequences) }
}

/** Creates a draft, optionally with its timeline, in one transaction. Never publishes. */
export function createCase(actor: Actor, fields: CaseFields, events: EventFields[] = []): CaseRecord {
  const value = prepareCase(fields, null)
  const timeline = events.map((event, index) => {
    try { return validateEvent(event) } catch (error) {
      if (error instanceof CaseServiceError) throw new CaseServiceError('VALIDATION_ERROR', error.message, error.details.map(d => ({ ...d, field: `events[${index}].${d.field ?? ''}` })))
      throw error
    }
  })
  const id = transaction(() => {
    const { lastInsertRowid } = db.prepare(`INSERT INTO dossiers (owner_id,${writableColumns.join(',')}) VALUES (?${',?'.repeat(writableColumns.length)})`)
      .run(actor.userId, ...writableColumns.map(c => value[c]))
    for (const event of timeline) db.prepare('INSERT INTO events (dossier_id,date,kind,description) VALUES (?,?,?,?)').run(lastInsertRowid, event.date, event.kind, event.description)
    return Number(lastInsertRowid)
  })
  return getCase(actor, id)
}

/**
 * Updates case fields. The owner may edit drafts, private and rejected cases; an administrator, cases under review or published.
 * With `expectedRevision`, the update is refused (CONFLICT) if the case changed since that revision: another tab or device saved first.
 */
export function updateCase(actor: Actor, caseId: number, fields: CaseFields, options: { expectedRevision?: number } = {}): CaseRecord {
  const row = getCase(actor, caseId)
  const allowed = (row.owner_id === actor.userId && ownerCanEdit(row.status)) || (actor.isAdmin && adminCanEdit(row.status))
  if (!allowed) throw new CaseServiceError('INVALID_TRANSITION', 'Le dossier n’est pas modifiable dans son statut actuel.')
  if (options.expectedRevision !== undefined && options.expectedRevision !== row.revision) throw new CaseServiceError('CONFLICT', 'Ce dossier a été modifié ailleurs depuis son ouverture.')
  const value = prepareCase(fields, row)
  const { changes } = db.prepare(`UPDATE dossiers SET ${writableColumns.map(c => `${c}=?`).join(',')}, revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=?`)
    .run(...writableColumns.map(c => value[c]), row.id, row.revision)
  if (!changes) throw new CaseServiceError('CONFLICT', 'Ce dossier a été modifié ailleurs depuis son ouverture.')
  return getCase(actor, row.id)
}

/** Fields still required to finalize the declaration, with their step. A rejected organisation counts as missing. */
export function missingForDeclaration(row: CaseRecord): CaseErrorDetail[] {
  const organisation = row.organisation_id === null ? null : getOrganisation(row.organisation_id)
  return missingForFinalization({ ...row, organisation_id: organisation && organisation.status !== 'rejected' ? organisation.id : null })
    .map(m => ({ field: m.field, message: m.label }))
}

/**
 * Finalizes the declaration: a complete draft becomes a private dossier. Nothing is published, posted or sent:
 * submission to moderation, publication and any claim to the organisation are later, separate steps.
 */
export function finalizeCase(actor: Actor, caseId: number): CaseRecord {
  const row = ownedEditableCase(actor, caseId)
  const missing = missingForDeclaration(row)
  if (missing.length) throw new CaseServiceError('INCOMPLETE_CASE', 'La déclaration est incomplète.', missing)
  if (row.status === 'draft') db.prepare("UPDATE dossiers SET status='private', revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='draft'").run(row.id)
  return getCase(actor, row.id)
}

/** Fields without which a case is neither submitted nor published. As for finalization, a rejected organisation counts as missing. */
export function missingForCase(row: CaseRecord) { return missingFields(row, hasRejectedOrganisation(row)) }
function requireComplete(row: CaseRecord, message: string) {
  const missing = missingForCase(row)
  if (!missing.length) return
  const rejected = missing.includes('organisation') && row.organisation.trim() !== ''
  throw new CaseServiceError('INCOMPLETE_CASE', rejected ? `${message} Son organisme a été rejeté par l’administration : choisissez-en un autre.` : message,
    missing.map(field => ({ field, message: field === 'organisation' && rejected ? 'rejected' : 'required' })))
}

/** Sends a complete draft (or a corrected rejected case) to moderation. */
export function submitCase(actor: Actor, caseId: number): CaseRecord {
  const row = ownedEditableCase(actor, caseId)
  requireComplete(row, 'Le dossier est incomplet.')
  db.prepare("UPDATE dossiers SET status='submitted', moderation_note='' WHERE id=? AND status=?").run(row.id, row.status)
  return getCase(actor, row.id)
}

/** Moderation decision. Administrators only, and only through the web UI. */
export function moderateCase(actor: Actor, caseId: number, decision: string, note: string): CaseRecord {
  if (!actor.isAdmin) throw new CaseServiceError('FORBIDDEN', 'Réservé à la modération.')
  const row = getCase(actor, caseId)
  const target = moderationTarget(row.status, decision)
  if (!target) throw new CaseServiceError('INVALID_TRANSITION', 'Décision impossible dans le statut actuel.')
  const reason = note.trim().slice(0, 2000)
  if (target === 'rejected' && !reason) throw new CaseServiceError('VALIDATION_ERROR', 'Indiquez le motif du refus : il sera transmis au contributeur.', [{ field: 'note', message: 'required' }])
  if (target === 'published') requireComplete(row, 'Ce dossier est incomplet et ne peut pas être publié.')
  db.prepare("UPDATE dossiers SET status=?, moderation_note=?, published_at=CASE WHEN ?='published' THEN date('now') ELSE NULL END WHERE id=? AND status=?").run(target, reason, target, row.id, row.status)
  return getCase(actor, row.id)
}

// --- Timeline ----------------------------------------------------------------

export function listEvents(actor: Actor, caseId: number): EventRecord[] {
  getCase(actor, caseId)
  return db.prepare('SELECT id,date,kind,description FROM events WHERE dossier_id=? ORDER BY date,id').all(caseId) as EventRecord[]
}

export function addEvent(actor: Actor, caseId: number, fields: EventFields): EventRecord {
  const row = ownedEditableCase(actor, caseId)
  const event = validateEvent(fields)
  const { lastInsertRowid } = db.prepare('INSERT INTO events (dossier_id,date,kind,description) VALUES (?,?,?,?)').run(row.id, event.date, event.kind, event.description)
  return { id: Number(lastInsertRowid), ...event }
}

export function removeEvent(actor: Actor, caseId: number, eventId: number): void {
  const row = ownedEditableCase(actor, caseId)
  const { changes } = db.prepare('DELETE FROM events WHERE id=? AND dossier_id=?').run(eventId, row.id)
  if (!changes) throw new CaseServiceError('NOT_FOUND', 'Événement introuvable.')
}

// --- Evidence ----------------------------------------------------------------

const evidenceColumns = "id,kind,name,mime,COALESCE(length(content),0) AS size,url,visibility,original_id,created_at"
/** node:sqlite rows have a null prototype, which React refuses to pass to client components: copy them into plain objects. */
const plain = (row: object) => ({ ...row }) as EvidenceRecord
export function listEvidence(actor: Actor, caseId: number): EvidenceRecord[] {
  getCase(actor, caseId)
  return db.prepare(`SELECT ${evidenceColumns} FROM evidence WHERE dossier_id=? ORDER BY COALESCE(original_id,id),id`).all(caseId).map(plain)
}
function evidenceOf(caseId: number, evidenceId: number | undefined) {
  const item = evidenceId === undefined ? undefined : db.prepare(`SELECT ${evidenceColumns} FROM evidence WHERE id=? AND dossier_id=?`).get(evidenceId, caseId) as EvidenceRecord | undefined
  if (!item) throw new CaseServiceError('NOT_FOUND', 'Pièce introuvable.')
  return plain(item)
}
const hasVersion = (evidenceId: number) => !!db.prepare('SELECT 1 FROM evidence WHERE original_id=?').get(evidenceId)
const fileName = (name: string) => name.replace(/[\\/\u0000-\u001f]/g, '_').trim().slice(0, 200)

/**
 * Stores a private evidence file after checking its size and that its content matches its declared type.
 * An anonymised version replaces any previous version of its original, and makes the original private.
 */
export function addEvidence(actor: Actor, caseId: number, upload: EvidenceUpload, maxBytes = Infinity): EvidenceRecord {
  const row = ownedEditableCase(actor, caseId)
  const limit = Math.min(maxBytes, evidenceLimit(upload.declaredType))
  if (!upload.content.length || upload.content.length > limit) {
    throw new CaseServiceError('FILE_TOO_LARGE', limit === maxEvidenceBytes ? 'Choisissez un fichier de 5 Mo maximum.' : limit % (1024 * 1024) === 0 ? `Choisissez un fichier de ${limit / 1024 / 1024} Mo maximum.` : `Choisissez un fichier de ${Math.floor(limit / 1024)} Ko maximum.`)
  }
  const mime = detectEvidenceType(upload.content, upload.declaredType)
  if (!mime) throw new CaseServiceError('UNSUPPORTED_FILE', 'Fichier refusé : formats acceptés PNG, JPEG, WebP, PDF, texte, Word (.docx), MP4 et WebM, et le contenu doit correspondre au format.')
  const name = fileName(upload.name) || 'piece'
  if (upload.replacesId !== undefined) {
    const current = evidenceOf(row.id, upload.replacesId)
    if (current.kind !== 'file') throw new CaseServiceError('VALIDATION_ERROR', 'Seul un fichier peut être remplacé.', [{ field: 'replacesId', message: 'not a file' }])
    db.prepare("UPDATE evidence SET name=?, mime=?, content=?, visibility='private' WHERE id=?").run(name, mime, upload.content, current.id)
    return evidenceOf(row.id, current.id)
  }
  if (upload.originalId !== undefined) {
    const original = evidenceOf(row.id, upload.originalId)
    if (original.kind !== 'file' || original.original_id !== null) throw new CaseServiceError('VALIDATION_ERROR', 'Une version anonymisée se rattache à un fichier original.', [{ field: 'originalId', message: 'not an original file' }])
  }
  const id = transaction(() => {
    if (upload.originalId !== undefined) {
      db.prepare('DELETE FROM evidence WHERE original_id=?').run(upload.originalId)
      db.prepare("UPDATE evidence SET visibility='private' WHERE id=?").run(upload.originalId)
    }
    const { lastInsertRowid } = db.prepare("INSERT INTO evidence (dossier_id,kind,name,mime,content,original_id) VALUES (?,'file',?,?,?,?)").run(row.id, name, mime, upload.content, upload.originalId ?? null)
    return Number(lastInsertRowid)
  })
  return evidenceOf(row.id, id)
}

/** Adds an external link (article, post, page) as private evidence. */
export function addLink(actor: Actor, caseId: number, link: { url: string; name: string }): EvidenceRecord {
  const row = ownedEditableCase(actor, caseId)
  const url = link.url.trim()
  let parsed: URL | null = null
  try { parsed = new URL(url) } catch { /* reported below */ }
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || url.length > 1000) throw new CaseServiceError('VALIDATION_ERROR', 'Indiquez une adresse web commençant par http:// ou https://.', [{ field: 'url', message: 'invalid' }])
  const name = fileName(link.name) || parsed.hostname
  const { lastInsertRowid } = db.prepare("INSERT INTO evidence (dossier_id,kind,name,url) VALUES (?,'link',?,?)").run(row.id, name, url)
  return evidenceOf(row.id, Number(lastInsertRowid))
}

/**
 * Chooses whether an item may be shown publicly once the dossier is published. Everything is private by default.
 * An original that has an anonymised version stays private: the version is the one meant for publication.
 */
export function setEvidenceVisibility(actor: Actor, caseId: number, evidenceId: number, visibility: EvidenceVisibility): EvidenceRecord {
  const row = ownedEditableCase(actor, caseId)
  const item = evidenceOf(row.id, evidenceId)
  if (visibility !== 'private' && visibility !== 'public') throw new CaseServiceError('VALIDATION_ERROR', 'Visibilité invalide.', [{ field: 'visibility', message: 'invalid' }])
  if (visibility === 'public' && hasVersion(item.id)) throw new CaseServiceError('VALIDATION_ERROR', 'Cet original a une version anonymisée : rendez publique la version anonymisée, l’original reste privé.', [{ field: 'visibility', message: 'original with anonymised version' }])
  db.prepare('UPDATE evidence SET visibility=? WHERE id=?').run(visibility, item.id)
  return evidenceOf(row.id, item.id)
}

/** Removes an item; removing an original also removes its anonymised version. */
export function removeEvidence(actor: Actor, caseId: number, evidenceId: number): void {
  const row = ownedEditableCase(actor, caseId)
  const { changes } = db.prepare('DELETE FROM evidence WHERE id=? AND dossier_id=?').run(evidenceId, row.id)
  if (!changes) throw new CaseServiceError('NOT_FOUND', 'Pièce introuvable.')
}

/**
 * File content for its case owner or an administrator; for anyone else (`actor` null for anonymous visitors),
 * only a file explicitly made public, on a published dossier. Access is decided here, server side.
 */
export function getEvidenceFile(actor: Actor | null, evidenceId: number) {
  const file = Number.isSafeInteger(evidenceId) ? db.prepare("SELECT evidence.name, evidence.mime, evidence.content, evidence.visibility, dossiers.owner_id, dossiers.status FROM evidence JOIN dossiers ON dossiers.id=evidence.dossier_id WHERE evidence.id=? AND evidence.kind='file'").get(evidenceId) as { name: string; mime: string; content: Uint8Array; visibility: string; owner_id: number; status: string } | undefined : undefined
  const allowed = file && ((actor && (file.owner_id === actor.userId || actor.isAdmin)) || (file.visibility === 'public' && file.status === 'published'))
  if (!file || !allowed) throw new CaseServiceError('NOT_FOUND', 'Pièce introuvable.')
  return { name: file.name, mime: file.mime, content: file.content }
}

// --- Reference data ------------------------------------------------------------

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
function referenceList(table: 'categories' | 'consequences', query?: string) {
  const names = (db.prepare(`SELECT name FROM ${table} ORDER BY name`).all() as { name: string }[]).map(r => r.name)
  const needle = query?.trim() ? normalize(query) : ''
  return needle ? names.filter(name => normalize(name).includes(needle)) : names
}
export const listCategories = (query?: string) => referenceList('categories', query)
export const listConsequences = () => referenceList('consequences')
