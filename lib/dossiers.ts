import { formatDate, type Dossier } from '@/lib/demo-data'
import { publicCoordinates } from '@/lib/observatory'

/** Règles métier des dossiers : validation, transitions de statut et projection publique. */

export type DossierStatus = 'draft' | 'submitted' | 'published' | 'rejected'
export const statusLabels: Record<DossierStatus, string> = { draft: 'Brouillon', submitted: 'Soumis à la modération', published: 'Publié', rejected: 'Refusé' }

export type EventKind = 'fait' | 'demarche' | 'reponse' | 'resolution'
export const eventKindLabels: Record<EventKind, string> = { fait: 'Fait', demarche: 'Démarche ou réclamation', reponse: 'Réponse de l’organisme', resolution: 'Résolution' }
const isEventKind = (kind: string): kind is EventKind => Object.hasOwn(eventKindLabels, kind)

/** `field` nomme le champ fautif pour les interfaces programmatiques ; `error` est le message affiché. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string; field?: string }
type Raw = Partial<Record<string, string>>

export const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export type DossierInput = { title: string; description: string; organisation: string; category: string; incident_date: string; city: string; latitude: number | null; longitude: number | null }
const limits = { title: 200, description: 20000, organisation: 200, category: 100, city: 120 } as const

export function parseDossierInput(raw: Raw): Result<DossierInput> {
  const text = (key: string) => (raw[key] ?? '').trim()
  const value = { title: text('title'), description: text('description'), organisation: text('organisation'), category: text('category'), incident_date: text('incident_date'), city: text('city') }
  for (const [key, max] of Object.entries(limits)) if (value[key as keyof typeof limits].length > max) return { ok: false, error: `Un champ dépasse ${max} caractères.`, field: key }
  if (value.incident_date && !isIsoDate(value.incident_date)) return { ok: false, error: 'La date de l’incident est invalide.', field: 'incident_date' }
  const lat = text('latitude'), lon = text('longitude')
  if (!!lat !== !!lon) return { ok: false, error: 'Indiquez la latitude et la longitude, ou aucune des deux.', field: 'latitude' }
  const latitude = lat ? Number(lat) : null, longitude = lon ? Number(lon) : null
  if ((latitude !== null && !(Math.abs(latitude) <= 90)) || (longitude !== null && !(Math.abs(longitude) <= 180))) return { ok: false, error: 'Les coordonnées sont invalides.', field: latitude !== null && !(Math.abs(latitude) <= 90) ? 'latitude' : 'longitude' }
  return { ok: true, value: { ...value, latitude, longitude } }
}

const required = [['title', 'le titre'], ['description', 'la description'], ['organisation', 'l’organisme'], ['category', 'la catégorie'], ['incident_date', 'la date']] as const
export type RequiredField = (typeof required)[number][0]
/** Libellés des champs requis manquants, pour l'interface. */
export function missingForSubmission(d: Record<RequiredField, string>) {
  return required.filter(([key]) => !d[key].trim()).map(([, label]) => label)
}
/** Noms des champs requis manquants, pour les interfaces programmatiques. */
export function missingFields(d: Record<RequiredField, string>): RequiredField[] {
  return required.filter(([key]) => !d[key].trim()).map(([key]) => key)
}

export const ownerCanEdit = (status: string) => status === 'draft' || status === 'rejected'
export const adminCanEdit = (status: string) => status === 'submitted' || status === 'published'

/** Statut résultant d'une décision de modération, ou null si la transition est interdite. */
export function moderationTarget(status: string, decision: string): DossierStatus | null {
  if (decision === 'approve') return status === 'submitted' ? 'published' : null
  if (decision === 'reject') return status === 'submitted' || status === 'published' ? 'rejected' : null
  return null
}

export function parseEventInput(raw: Raw): Result<{ date: string; kind: EventKind; description: string }> {
  const date = (raw.date ?? '').trim(), kind = (raw.kind ?? '').trim(), description = (raw.description ?? '').trim()
  const field = !isIsoDate(date) ? 'date' : !isEventKind(kind) ? 'kind' : !description || description.length > 5000 ? 'description' : null
  if (field || !isEventKind(kind)) return { ok: false, error: 'Événement invalide : date, type et description sont requis.', field: field ?? 'kind' }
  return { ok: true, value: { date, kind, description } }
}

export const evidenceTypes = {
  'image/png': 'Image PNG', 'image/jpeg': 'Image JPEG', 'image/webp': 'Image WebP', 'application/pdf': 'PDF', 'text/plain': 'Texte',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Document Word',
} as const
export const maxEvidenceBytes = 5 * 1024 * 1024
const startsWith = (bytes: Uint8Array, signature: string, offset = 0) => [...signature].every((c, i) => bytes[offset + i] === c.charCodeAt(0))

/** Vérifie que le contenu correspond au type déclaré : le type fourni par le navigateur n'est pas une preuve. */
export function detectEvidenceType(bytes: Uint8Array, declared: string): keyof typeof evidenceTypes | null {
  if (!bytes.length) return null
  switch (declared) {
    case 'image/png': return startsWith(bytes, '\x89PNG\r\n\x1a\n') ? declared : null
    case 'image/jpeg': return startsWith(bytes, '\xff\xd8\xff') ? declared : null
    case 'image/webp': return startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8) ? declared : null
    case 'application/pdf': return startsWith(bytes, '%PDF-') ? declared : null
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': return startsWith(bytes, 'PK\x03\x04') ? declared : null
    case 'text/plain':
      if (bytes.includes(0)) return null
      try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return declared } catch { return null }
    default: return null
  }
}

export type PublishedRow = { id: number; title: string; description: string; organisation: string; category: string; incident_date: string; city: string; latitude: number | null; longitude: number | null; published_at: string | null }
export type PublicEvent = { date: string; kind: string }

/**
 * Projection publique d'un dossier publié. Seuls les champs relus par la modération sont exposés :
 * ni propriétaire, ni pièces, ni description des événements (seulement leur type et leur date).
 */
export function toPublicDossier(row: PublishedRow, events: PublicEvent[], evidenceCount: number): Dossier {
  const publicationDate = (row.published_at ?? '').slice(0, 10)
  const timeline = events.filter(e => e.kind !== 'fait' && isEventKind(e.kind)).sort((a, b) => a.date.localeCompare(b.date))
  const first = (kind: EventKind) => timeline.find(e => e.kind === kind)?.date ?? null
  const firstResponseDate = first('reponse'), resolutionDate = first('resolution')
  const located = row.city !== ''
  const geography: Dossier['geography'] = { country: 'France', region: null, city: located ? row.city : null, postalCode: null, latitude: row.latitude, longitude: row.longitude, precision: located ? 'city' : 'unknown', type: located ? 'physical' : 'unknown' }
  const base: Dossier = {
    slug: `${row.id}-${slugify(row.title)}`, organisation: row.organisation, initials: row.organisation.slice(0, 2).toUpperCase(), organisationSlug: slugify(row.organisation),
    category: row.category, title: row.title, excerpt: row.description.length > 200 ? `${row.description.slice(0, 199)}…` : row.description,
    publicationDate, incidentDate: row.incident_date || null, firstResponseDate, resolutionDate, geography,
    evidence: evidenceCount > 0 ? 'available' : 'unavailable',
    statusHistory: timeline.map(e => ({ status: eventKindLabels[e.kind as EventKind], date: e.date })),
    status: resolutionDate ? 'Résolu' : firstResponseDate ? 'Réponse reçue' : 'Sans réponse',
    supports: 0, fucks: 0, narrative: row.description.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean),
    date: publicationDate ? formatDate(publicationDate) : '', location: located ? row.city : 'Lieu non renseigné',
  }
  const coordinates = publicCoordinates(base)
  return { ...base, geography: { ...geography, longitude: coordinates?.[0] ?? null, latitude: coordinates?.[1] ?? null } }
}

/** Longueur maximale du texte pour X : 280 caractères, moins le lien (compté 23) et l'espace qui le précède. */
export const xTextLimit = 280 - 1 - 23

/** Texte proposé pour X ; le lien du dossier est ajouté par l'intention de publication. */
export function prepareXMessage(d: { title: string; organisation: string }) {
  const text = `Dossier de test sur FuckLog — ${d.organisation} : ${d.title}`
  return text.length > xTextLimit ? `${text.slice(0, xTextLimit - 1)}…` : text
}
