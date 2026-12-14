import 'server-only'
import db from './db'
import {
  adminCanEdit, detectEvidenceType, maxEvidenceBytes, missingFields, moderationTarget, ownerCanEdit, parseDossierInput, parseEventInput,
  type DossierStatus, type EventKind,
} from '@/lib/dossiers'

/**
 * Case service: the single implementation of case operations, shared by the web UI (server actions),
 * the REST API and the MCP server. Every function checks authorization against the given actor.
 */

/** Who performs the operation. `isAdmin` grants moderation rights; agent channels always pass `false`. */
export type Actor = { userId: number; isAdmin: boolean }

export type CaseErrorCode = 'VALIDATION_ERROR' | 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_TRANSITION' | 'INCOMPLETE_CASE' | 'UNSUPPORTED_FILE' | 'FILE_TOO_LARGE'
export type CaseErrorDetail = { field?: string; message: string }

export class CaseServiceError extends Error {
  constructor(readonly code: CaseErrorCode, message: string, readonly details: CaseErrorDetail[] = []) {
    super(message)
    this.name = 'CaseServiceError'
  }
}

export type CaseRecord = {
  id: number; owner_id: number; title: string; description: string; organisation: string; category: string; incident_date: string
  city: string; latitude: number | null; longitude: number | null; status: DossierStatus; moderation_note: string; published_at: string | null; created_at: string
}
export type EventRecord = { id: number; date: string; kind: EventKind; description: string }
export type EvidenceRecord = { id: number; name: string; mime: string; size: number }

/** Raw case fields, as strings, in the persistence naming. Missing keys keep their current value on update. */
export type CaseFields = Partial<Record<'title' | 'description' | 'organisation' | 'category' | 'incident_date' | 'city' | 'latitude' | 'longitude', string>>
export type EventFields = { date: string; kind: string; description: string }
export type EvidenceUpload = { name: string; declaredType: string; content: Uint8Array }

const caseColumns = 'id,owner_id,title,description,organisation,category,incident_date,city,latitude,longitude,status,moderation_note,published_at,created_at'

function transaction<T>(run: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function validateCase(fields: CaseFields) {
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
  const row = Number.isSafeInteger(caseId) && caseId > 0 ? db.prepare(`SELECT ${caseColumns} FROM dossiers WHERE id=?`).get(caseId) as CaseRecord | undefined : undefined
  if (!row || (row.owner_id !== actor.userId && !actor.isAdmin)) throw new CaseServiceError('NOT_FOUND', 'Dossier introuvable.')
  return row
}

/** A case its owner may still complete (draft or rejected). */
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
  return db.prepare(`SELECT ${caseColumns} FROM dossiers WHERE owner_id=? AND (? IS NULL OR status=?)
    AND (? IS NULL OR title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR organisation LIKE ? ESCAPE '\\')
    ORDER BY id DESC LIMIT ?`).all(actor.userId, search.status ?? null, search.status ?? null, query, query, query, query, limit) as CaseRecord[]
}

/** Creates a draft, optionally with its timeline, in one transaction. Never publishes. */
export function createCase(actor: Actor, fields: CaseFields, events: EventFields[] = []): CaseRecord {
  const value = validateCase(fields)
  const timeline = events.map((event, index) => {
    try { return validateEvent(event) } catch (error) {
      if (error instanceof CaseServiceError) throw new CaseServiceError('VALIDATION_ERROR', error.message, error.details.map(d => ({ ...d, field: `events[${index}].${d.field ?? ''}` })))
      throw error
    }
  })
  const id = transaction(() => {
    const { lastInsertRowid } = db.prepare('INSERT INTO dossiers (owner_id,title,description,organisation,category,incident_date,city,latitude,longitude) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(actor.userId, value.title, value.description, value.organisation, value.category, value.incident_date, value.city, value.latitude, value.longitude)
    for (const event of timeline) db.prepare('INSERT INTO events (dossier_id,date,kind,description) VALUES (?,?,?,?)').run(lastInsertRowid, event.date, event.kind, event.description)
    return Number(lastInsertRowid)
  })
  return getCase(actor, id)
}

/** Updates case fields. The owner may edit drafts and rejected cases; an administrator, cases under review or published. */
export function updateCase(actor: Actor, caseId: number, fields: CaseFields): CaseRecord {
  const row = getCase(actor, caseId)
  const allowed = (row.owner_id === actor.userId && ownerCanEdit(row.status)) || (actor.isAdmin && adminCanEdit(row.status))
  if (!allowed) throw new CaseServiceError('INVALID_TRANSITION', 'Le dossier n’est pas modifiable dans son statut actuel.')
  const current: CaseFields = { title: row.title, description: row.description, organisation: row.organisation, category: row.category, incident_date: row.incident_date, city: row.city, latitude: row.latitude === null ? '' : String(row.latitude), longitude: row.longitude === null ? '' : String(row.longitude) }
  const value = validateCase({ ...current, ...fields })
  db.prepare('UPDATE dossiers SET title=?,description=?,organisation=?,category=?,incident_date=?,city=?,latitude=?,longitude=? WHERE id=?')
    .run(value.title, value.description, value.organisation, value.category, value.incident_date, value.city, value.latitude, value.longitude, row.id)
  return getCase(actor, row.id)
}

export function missingForCase(row: CaseRecord) { return missingFields(row) }

/** Sends a complete draft (or a corrected rejected case) to moderation. */
export function submitCase(actor: Actor, caseId: number): CaseRecord {
  const row = ownedEditableCase(actor, caseId)
  const missing = missingFields(row)
  if (missing.length) throw new CaseServiceError('INCOMPLETE_CASE', 'Le dossier est incomplet.', missing.map(field => ({ field, message: 'required' })))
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
  if (target === 'published' && missingFields(row).length) throw new CaseServiceError('INCOMPLETE_CASE', 'Ce dossier est incomplet et ne peut pas être publié.')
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

export function listEvidence(actor: Actor, caseId: number): EvidenceRecord[] {
  getCase(actor, caseId)
  return db.prepare('SELECT id,name,mime,length(content) AS size FROM evidence WHERE dossier_id=? ORDER BY id').all(caseId) as EvidenceRecord[]
}

/** Stores a private evidence file after checking its size and that its content matches its declared type. */
export function addEvidence(actor: Actor, caseId: number, upload: EvidenceUpload, maxBytes = maxEvidenceBytes): EvidenceRecord {
  const row = ownedEditableCase(actor, caseId)
  const limit = Math.min(maxBytes, maxEvidenceBytes)
  if (!upload.content.length || upload.content.length > limit) throw new CaseServiceError('FILE_TOO_LARGE', limit === maxEvidenceBytes ? 'Choisissez un fichier de 5 Mo maximum.' : `Choisissez un fichier de ${Math.floor(limit / 1024)} Ko maximum.`)
  const mime = detectEvidenceType(upload.content, upload.declaredType)
  if (!mime) throw new CaseServiceError('UNSUPPORTED_FILE', 'Fichier refusé : formats acceptés PNG, JPEG, WebP, PDF, texte et Word (.docx), et le contenu doit correspondre au format.')
  const name = upload.name.replace(/[\\/\u0000-\u001f]/g, '_').trim().slice(0, 200) || 'piece'
  const { lastInsertRowid } = db.prepare('INSERT INTO evidence (dossier_id,name,mime,content) VALUES (?,?,?,?)').run(row.id, name, mime, upload.content)
  return { id: Number(lastInsertRowid), name, mime, size: upload.content.length }
}

export function removeEvidence(actor: Actor, caseId: number, evidenceId: number): void {
  const row = ownedEditableCase(actor, caseId)
  const { changes } = db.prepare('DELETE FROM evidence WHERE id=? AND dossier_id=?').run(evidenceId, row.id)
  if (!changes) throw new CaseServiceError('NOT_FOUND', 'Pièce introuvable.')
}

/** Evidence content for its case owner or an administrator. */
export function getEvidenceFile(actor: Actor, evidenceId: number) {
  const file = Number.isSafeInteger(evidenceId) ? db.prepare('SELECT evidence.name, evidence.mime, evidence.content, dossiers.owner_id FROM evidence JOIN dossiers ON dossiers.id=evidence.dossier_id WHERE evidence.id=?').get(evidenceId) as { name: string; mime: string; content: Uint8Array; owner_id: number } | undefined : undefined
  if (!file || (file.owner_id !== actor.userId && !actor.isAdmin)) throw new CaseServiceError('NOT_FOUND', 'Pièce introuvable.')
  return file
}

// --- Reference data ------------------------------------------------------------

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
function referenceList(table: 'organisations' | 'categories', query?: string) {
  const names = (db.prepare(`SELECT name FROM ${table} ORDER BY name`).all() as { name: string }[]).map(r => r.name)
  const needle = query?.trim() ? normalize(query) : ''
  return needle ? names.filter(name => normalize(name).includes(needle)) : names
}
export const listOrganizations = (query?: string) => referenceList('organisations', query)
export const listCategories = (query?: string) => referenceList('categories', query)
