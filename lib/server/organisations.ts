import 'server-only'
import db, { transaction } from './db'
import { fold as foldText } from '@/lib/text'
import { CaseServiceError, type Actor } from './errors'

/**
 * Organisation catalogue. Contributors search it and may propose a provisional organisation;
 * administrators validate, correct, merge or reject entries. Dossiers keep the organisation's
 * display name in `dossiers.organisation`, kept in sync here on rename and merge.
 */

export type OrganisationStatus = 'validated' | 'provisional' | 'rejected'
export const organisationStatusLabels: Record<OrganisationStatus, string> = { validated: 'Validé', provisional: 'Provisoire, à vérifier', rejected: 'Rejeté' }
export type OrganisationRecord = {
  id: number; name: string; aliases: string[]; x_handle: string; website: string; description: string
  status: OrganisationStatus; created_by: number | null; created_at: string
}
type Row = Omit<OrganisationRecord, 'aliases'> & { aliases: string }

const columns = 'id,name,aliases,x_handle,website,description,status,created_by,created_at'
const fold = (s: string) => foldText(s).trim()
const handleKey = (s: string) => fold(s).replace(/^@/, '')
function toRecord(row: Row): OrganisationRecord {
  let aliases: unknown
  try { aliases = JSON.parse(row.aliases) } catch { aliases = [] }
  return { ...row, aliases: Array.isArray(aliases) ? aliases.filter((a): a is string => typeof a === 'string') : [] }
}
const all = () => (db.prepare(`SELECT ${columns} FROM organisations ORDER BY name`).all() as Row[]).map(toRecord)

export function getOrganisation(id: number): OrganisationRecord | null {
  const row = Number.isSafeInteger(id) ? db.prepare(`SELECT ${columns} FROM organisations WHERE id=?`).get(id) as Row | undefined : undefined
  return row ? toRecord(row) : null
}

/** Catalogue entries a contributor may choose: validated, then provisional ones. */
const selectable = (o: OrganisationRecord) => o.status !== 'rejected'

/** Ranked search on name, aliases and X handle, ignoring case and accents. */
export function searchOrganisations(query: string, limit = 12): OrganisationRecord[] {
  const needle = fold(query), handle = handleKey(query)
  if (!needle) return []
  const score = (o: OrganisationRecord) => {
    const names = [o.name, ...o.aliases].map(fold)
    if (names.includes(needle) || (o.x_handle && handleKey(o.x_handle) === handle)) return 3
    if (names.some(n => n.startsWith(needle))) return 2
    if (names.some(n => n.includes(needle)) || (o.x_handle && handleKey(o.x_handle).includes(handle))) return 1
    return 0
  }
  return all().filter(selectable).map(o => ({ o, s: score(o) })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || Number(b.o.status === 'validated') - Number(a.o.status === 'validated') || a.o.name.localeCompare(b.o.name, 'fr'))
    .slice(0, limit).map(x => x.o)
}

/** Exact match on the name or an alias, among selectable organisations. */
export function findOrganisationByName(name: string): OrganisationRecord | null {
  const key = fold(name)
  return key ? all().find(o => selectable(o) && [o.name, ...o.aliases].some(n => fold(n) === key)) ?? null : null
}

/** Whether a case names an organisation the administration rejected: its linked entry or, without one, a written name that only matches rejected entries. */
export function hasRejectedOrganisation(row: { organisation_id: number | null; organisation: string }): boolean {
  if (row.organisation_id !== null) return getOrganisation(row.organisation_id)?.status === 'rejected'
  const key = fold(row.organisation)
  return key !== '' && !findOrganisationByName(row.organisation) && all().some(o => [o.name, ...o.aliases].some(n => fold(n) === key))
}

/** Organisation names offered to agents (validated and provisional). */
export function listOrganizations(query?: string): string[] {
  const needle = query ? fold(query) : ''
  return all().filter(selectable).map(o => o.name).filter(name => !needle || fold(name).includes(needle))
}

// --- Validation ----------------------------------------------------------------------

const invalid = (field: string, message: string) => new CaseServiceError('VALIDATION_ERROR', message, [{ field, message }])
function cleanName(name: string) {
  const value = name.replace(/\s+/g, ' ').trim()
  if (!value || value.length > 200) throw invalid('name', 'Indiquez le nom de l’organisme (200 caractères maximum).')
  return value
}
/** X handles: 1 to 15 letters, digits or underscores, stored without the leading @. */
export function cleanXHandle(handle: string) {
  const value = handle.trim().replace(/^@/, '')
  if (value && !/^[A-Za-z0-9_]{1,15}$/.test(value)) throw invalid('xHandle', 'Identifiant X invalide : 15 lettres, chiffres ou « _ » au maximum.')
  return value
}
function cleanWebsite(url: string) {
  const value = url.trim()
  if (!value) return ''
  try { if (value.length <= 500 && ['http:', 'https:'].includes(new URL(value).protocol)) return value } catch { /* reported below */ }
  throw invalid('website', 'Le site doit être une adresse web commençant par http:// ou https://.')
}
function cleanAliases(aliases: string[], name: string) {
  const seen = new Set([fold(name)]), out: string[] = []
  for (const alias of aliases.map(a => a.replace(/\s+/g, ' ').trim())) {
    if (!alias || alias.length > 200 || seen.has(fold(alias))) continue
    seen.add(fold(alias)); out.push(alias)
  }
  if (out.length > 30) throw invalid('aliases', '30 alias au maximum.')
  return out
}
const requireAdmin = (actor: Actor) => { if (!actor.isAdmin) throw new CaseServiceError('FORBIDDEN', 'Réservé à l’administration.') }

// --- Contributors -----------------------------------------------------------------------

/**
 * Proposes an organisation missing from the catalogue. It is provisional until an administrator reviews it,
 * and can be used right away. An organisation already known under that name (or alias) is returned instead.
 */
export function proposeOrganisation(actor: Actor, input: { name: string; xHandle?: string }): { organisation: OrganisationRecord; created: boolean } {
  const name = cleanName(input.name), xHandle = cleanXHandle(input.xHandle ?? '')
  const existing = findOrganisationByName(name)
  if (existing) return { organisation: existing, created: false }
  const { lastInsertRowid } = db.prepare("INSERT INTO organisations (name,x_handle,status,created_by) VALUES (?,?,'provisional',?)").run(name, xHandle, actor.userId)
  return { organisation: getOrganisation(Number(lastInsertRowid)) as OrganisationRecord, created: true }
}

// --- Administration -----------------------------------------------------------------------

export type OrganisationInput = { name: string; aliases: string[]; xHandle: string; website: string; description: string; status: OrganisationStatus }

/** Creates (id null) or corrects an organisation. A rename is applied to the dossiers linked to it. */
export function saveOrganisation(actor: Actor, id: number | null, input: OrganisationInput): OrganisationRecord {
  requireAdmin(actor)
  const name = cleanName(input.name)
  const values = [name, JSON.stringify(cleanAliases(input.aliases, name)), cleanXHandle(input.xHandle), cleanWebsite(input.website)]
  const description = input.description.trim()
  if (description.length > 1000) throw invalid('description', 'Description : 1000 caractères maximum.')
  if (!['validated', 'provisional', 'rejected'].includes(input.status)) throw invalid('status', 'Statut invalide.')
  const twin = findOrganisationByName(name)
  if (twin && twin.id !== id) throw invalid('name', `« ${twin.name} » porte déjà ce nom ou cet alias : fusionnez plutôt les deux organismes.`)
  return transaction(() => {
    if (id === null) {
      const { lastInsertRowid } = db.prepare('INSERT INTO organisations (name,aliases,x_handle,website,description,status,created_by) VALUES (?,?,?,?,?,?,?)').run(...values, description, input.status, actor.userId)
      return getOrganisation(Number(lastInsertRowid)) as OrganisationRecord
    }
    if (!getOrganisation(id)) throw new CaseServiceError('NOT_FOUND', 'Organisme introuvable.')
    db.prepare('UPDATE organisations SET name=?,aliases=?,x_handle=?,website=?,description=?,status=? WHERE id=?').run(...values, description, input.status, id)
    db.prepare('UPDATE dossiers SET organisation=? WHERE organisation_id=?').run(name, id)
    return getOrganisation(id) as OrganisationRecord
  })
}

/** Rejects a suggestion. Its dossiers keep their link, so nothing a contributor wrote is lost; they are asked to choose another organisation. */
export function rejectOrganisation(actor: Actor, id: number): void {
  requireAdmin(actor)
  const { changes } = db.prepare("UPDATE organisations SET status='rejected' WHERE id=?").run(id)
  if (!changes) throw new CaseServiceError('NOT_FOUND', 'Organisme introuvable.')
}

/** Merges a duplicate into a target: its dossiers move to the target, its names become aliases, then it is deleted. */
export function mergeOrganisations(actor: Actor, sourceId: number, targetId: number): OrganisationRecord {
  requireAdmin(actor)
  if (sourceId === targetId) throw invalid('target', 'Choisissez deux organismes différents.')
  const source = getOrganisation(sourceId), target = getOrganisation(targetId)
  if (!source || !target) throw new CaseServiceError('NOT_FOUND', 'Organisme introuvable.')
  return transaction(() => {
    db.prepare('UPDATE dossiers SET organisation_id=?, organisation=? WHERE organisation_id=?').run(target.id, target.name, source.id)
    const aliases = cleanAliases([...target.aliases, source.name, ...source.aliases], target.name)
    db.prepare("UPDATE organisations SET aliases=?, x_handle=CASE WHEN x_handle='' THEN ? ELSE x_handle END, website=CASE WHEN website='' THEN ? ELSE website END WHERE id=?")
      .run(JSON.stringify(aliases), source.x_handle, source.website, target.id)
    db.prepare('DELETE FROM organisations WHERE id=?').run(source.id)
    return getOrganisation(target.id) as OrganisationRecord
  })
}

export type AdminOrganisation = OrganisationRecord & { dossiers: number }
/** Every organisation with its number of dossiers, provisional ones first. */
export function listOrganisationsForAdmin(): AdminOrganisation[] {
  const counts = new Map((db.prepare('SELECT organisation_id AS id, COUNT(*) AS n FROM dossiers WHERE organisation_id IS NOT NULL GROUP BY organisation_id').all() as { id: number; n: number }[]).map(r => [r.id, r.n]))
  const order: Record<OrganisationStatus, number> = { provisional: 0, validated: 1, rejected: 2 }
  return all().map(o => ({ ...o, dossiers: counts.get(o.id) ?? 0 })).sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name, 'fr'))
}
