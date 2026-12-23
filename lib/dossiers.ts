import { formatDate, type Dossier, type PublicEvidence } from '@/lib/demo-data'
import { publicCoordinates } from '@/lib/observatory'
import { fold, sameKeyword } from '@/lib/text'

/** Règles métier des dossiers : validation, transitions de statut et projection publique. */

/** `private` : dossier constitué (déclaration finalisée), privé tant qu'il n'est pas soumis puis publié par la modération. */
export type DossierStatus = 'draft' | 'private' | 'submitted' | 'published' | 'rejected'
export const statusLabels: Record<DossierStatus, string> = { draft: 'Brouillon', private: 'Dossier privé', submitted: 'Soumis à la modération', published: 'Publié', rejected: 'Refusé' }

export type EventKind = 'fait' | 'demarche' | 'reponse' | 'resolution'
export const eventKindLabels: Record<EventKind, string> = { fait: 'Fait', demarche: 'Démarche ou réclamation', reponse: 'Réponse de l’organisme', resolution: 'Résolution' }
const isEventKind = (kind: string): kind is EventKind => Object.hasOwn(eventKindLabels, kind)

/** `field` nomme le champ fautif pour les interfaces programmatiques ; `error` est le message affiché. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string; field?: string }
type Raw = Partial<Record<string, string>>

export type LocationType = 'physical' | 'digital' | 'other'
export const locationTypeLabels: Record<LocationType, string> = { physical: 'Lieu physique', digital: 'Service numérique', other: 'Autre ou non applicable' }
const isLocationType = (value: string): value is LocationType => Object.hasOwn(locationTypeLabels, value)

export const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Champs texte d'un dossier, dans le nommage de la persistance, avec leur longueur maximale. */
export const textFieldLimits = {
  title: 200, description: 20000, organisation: 200, category: 100, incident_date: 10, incident_time: 5,
  location_type: 10, location_name: 200, location_address: 300, location_url: 500, location_note: 500, city: 120,
  consequences_detail: 5000, expectations: 5000, steps_taken: 5000,
} as const
export type TextField = keyof typeof textFieldLimits
export const listLimits = { items: 20, keyword: 40, consequence: 100 } as const

/** Saisie brute : textes et coordonnées en chaînes, listes en tableaux. Une clé absente vaut vide. */
export type DossierRawInput = Partial<Record<TextField | 'latitude' | 'longitude', string>> & { keywords?: string[]; consequences?: string[] }
export type DossierInput = Record<TextField, string> & { latitude: number | null; longitude: number | null; keywords: string[]; consequences: string[] }

/** Liste sans doublon (casse et accents ignorés), sans entrée vide ni trop longue, plafonnée. */
function cleanList(values: readonly string[], maxLength: number) {
  const seen = new Set<string>(), out: string[] = []
  for (const raw of values) {
    const value = raw.replace(/\s+/g, ' ').trim()
    if (!value || value.length > maxLength || seen.has(fold(value))) continue
    seen.add(fold(value)); out.push(value)
    if (out.length === listLimits.items) break
  }
  return out
}
export const normalizeKeywords = (values: readonly string[]) => cleanList(values, listLimits.keyword)
export { sameKeyword }

const isHttpUrl = (value: string) => { try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false } }

export function parseDossierInput(raw: DossierRawInput): Result<DossierInput> {
  const text = (key: TextField | 'latitude' | 'longitude') => (raw[key] ?? '').trim()
  const value = Object.fromEntries(Object.keys(textFieldLimits).map(key => [key, text(key as TextField)])) as Record<TextField, string>
  for (const [key, max] of Object.entries(textFieldLimits)) if (value[key as TextField].length > max) return { ok: false, error: `Un champ dépasse ${max} caractères.`, field: key }
  if (value.incident_date && !isIsoDate(value.incident_date)) return { ok: false, error: 'La date de l’incident est invalide.', field: 'incident_date' }
  if (value.incident_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.incident_time)) return { ok: false, error: 'L’heure de l’incident est invalide.', field: 'incident_time' }
  if (value.location_type && !isLocationType(value.location_type)) return { ok: false, error: 'Le type de localisation est invalide.', field: 'location_type' }
  if (value.location_url && !isHttpUrl(value.location_url)) return { ok: false, error: 'L’adresse web doit commencer par http:// ou https://.', field: 'location_url' }
  const lat = text('latitude'), lon = text('longitude')
  if (!!lat !== !!lon) return { ok: false, error: 'Indiquez la latitude et la longitude, ou aucune des deux.', field: 'latitude' }
  const latitude = lat ? Number(lat) : null, longitude = lon ? Number(lon) : null
  if ((latitude !== null && !(Math.abs(latitude) <= 90)) || (longitude !== null && !(Math.abs(longitude) <= 180))) return { ok: false, error: 'Les coordonnées sont invalides.', field: latitude !== null && !(Math.abs(latitude) <= 90) ? 'latitude' : 'longitude' }
  return { ok: true, value: { ...value, latitude, longitude, keywords: normalizeKeywords(raw.keywords ?? []), consequences: cleanList(raw.consequences ?? [], listLimits.consequence) } }
}

const required = [['title', 'le titre'], ['description', 'la description'], ['organisation', 'l’organisme'], ['category', 'la catégorie'], ['incident_date', 'la date']] as const
export type RequiredField = (typeof required)[number][0]
/** Champs requis manquants pour soumettre ou publier. Un organisme rejeté par l'administration compte comme manquant. */
const missingRequired = (d: Record<RequiredField, string>, organisationRejected: boolean) => required.filter(([key]) => !d[key].trim() || (key === 'organisation' && organisationRejected))
/** Libellés des champs requis manquants, pour l'interface. */
export const missingForSubmission = (d: Record<RequiredField, string>, organisationRejected = false) => missingRequired(d, organisationRejected).map(([, label]) => label)
/** Noms des champs requis manquants, pour les interfaces programmatiques. */
export const missingFields = (d: Record<RequiredField, string>, organisationRejected = false): RequiredField[] => missingRequired(d, organisationRejected).map(([key]) => key)

// --- Déclaration en étapes ---------------------------------------------------------

export type StepId = 'organisme' | 'incident' | 'recit' | 'preuves' | 'validation'
export const steps: { id: StepId; label: string }[] = [
  { id: 'organisme', label: 'Organisme' }, { id: 'incident', label: 'Incident' }, { id: 'recit', label: 'Récit' }, { id: 'preuves', label: 'Preuves' }, { id: 'validation', label: 'Validation' },
]
/** Étape où se saisit chaque champ, pour contextualiser les erreurs. */
export const fieldSteps: Partial<Record<TextField | 'organisation_id' | 'latitude' | 'longitude' | 'keywords' | 'consequences', StepId>> = {
  organisation_id: 'organisme', organisation: 'organisme',
  category: 'incident', consequences: 'incident', incident_date: 'incident', incident_time: 'incident', location_type: 'incident', location_name: 'incident',
  location_address: 'incident', location_url: 'incident', location_note: 'incident', city: 'incident', latitude: 'incident', longitude: 'incident',
  title: 'recit', description: 'recit', consequences_detail: 'recit', expectations: 'recit', steps_taken: 'recit', keywords: 'recit',
}

export type FinalizationInput = { organisation_id: number | null; category: string; incident_date: string; location_type: string; city: string; location_name: string; title: string; description: string }
export type MissingField = { field: keyof FinalizationInput; label: string; step: StepId }
const finalizationRules: (MissingField & { missing: (d: FinalizationInput) => boolean })[] = [
  { field: 'organisation_id', label: 'l’organisme', step: 'organisme', missing: d => d.organisation_id === null },
  { field: 'category', label: 'la catégorie', step: 'incident', missing: d => !d.category.trim() },
  { field: 'incident_date', label: 'la date de l’incident', step: 'incident', missing: d => !d.incident_date.trim() },
  { field: 'location_type', label: 'le type de localisation', step: 'incident', missing: d => !d.location_type },
  { field: 'city', label: 'la ville du lieu', step: 'incident', missing: d => d.location_type === 'physical' && !d.city.trim() },
  { field: 'location_name', label: 'le nom du site ou du service', step: 'incident', missing: d => d.location_type === 'digital' && !d.location_name.trim() },
  { field: 'title', label: 'le titre', step: 'recit', missing: d => !d.title.trim() },
  { field: 'description', label: 'la description des faits', step: 'recit', missing: d => !d.description.trim() },
]
/** Champs obligatoires manquants pour finaliser la déclaration, avec leur étape. */
export function missingForFinalization(d: FinalizationInput): MissingField[] {
  return finalizationRules.filter(rule => rule.missing(d)).map(({ field, label, step }) => ({ field, label, step }))
}

// --- Mots-clés suggérés --------------------------------------------------------------

const stopWords = new Set(fold(`alors aucun aucune aussi autre autres avant avec avoir avait avons bien cela celle celui cependant cette ceux chaque chez comme comment dans depuis
  donc dont elle elles encore entre etait etaient etre fait faire faut leur leurs lors mais meme moins mon nous notre nos ont pas par parce pendant peu peut plus plusieurs
  pour pourquoi puis quand quel quelle quelles quels sans sauf selon sera ses seul seulement son sont sous sur tant tous tout toute toutes tres une vers votre vous apres
  ainsi avoir dire etre jamais toujours deja ici rien quelque chose cest jai etais suis sommes avez avaient etes donc mes tes aux des les une est qui que quoi ceci cela
  lequel laquelle lesquels dont fois jour jours mois annee semaine ans encore reste recu`).split(/\s+/))
/**
 * Mots-clés proposés à partir du récit, sans service externe : mots significatifs les plus fréquents
 * (au moins quatre lettres, hors mots vides et mots-clés déjà retenus), à départager par ordre d'apparition.
 */
export function suggestKeywords(text: string, existing: readonly string[], max = 8): string[] {
  const taken = new Set(existing.map(k => fold(k.trim())))
  const counts = new Map<string, { word: string; count: number; first: number }>()
  const words = text.toLocaleLowerCase('fr').match(/[\p{L}][\p{L}'’-]*[\p{L}]/gu) ?? []
  words.forEach((raw, index) => {
    const word = raw.replace(/^[ldjmnstc]['’]/, '')
    const key = fold(word)
    if (word.length < 4 || stopWords.has(key) || taken.has(key)) return
    const entry = counts.get(key)
    if (entry) entry.count++
    else counts.set(key, { word, count: 1, first: index })
  })
  return [...counts.values()].sort((a, b) => b.count - a.count || a.first - b.first).slice(0, max).map(e => e.word)
}

export const ownerCanEdit = (status: string) => status === 'draft' || status === 'private' || status === 'rejected'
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
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Document Word', 'video/mp4': 'Vidéo MP4', 'video/webm': 'Vidéo WebM',
} as const
export type EvidenceMime = keyof typeof evidenceTypes
export const maxEvidenceBytes = 5 * 1024 * 1024
export const maxVideoBytes = 25 * 1024 * 1024
/** Taille maximale selon le type : les vidéos sont plus lourdes que les captures et documents. */
export const evidenceLimit = (mime: string) => mime.startsWith('video/') ? maxVideoBytes : maxEvidenceBytes
const startsWith = (bytes: Uint8Array, signature: string, offset = 0) => [...signature].every((c, i) => bytes[offset + i] === c.charCodeAt(0))

/** Vérifie que le contenu correspond au type déclaré : le type fourni par le navigateur n'est pas une preuve. */
export function detectEvidenceType(bytes: Uint8Array, declared: string): EvidenceMime | null {
  if (!bytes.length) return null
  switch (declared) {
    case 'image/png': return startsWith(bytes, '\x89PNG\r\n\x1a\n') ? declared : null
    case 'image/jpeg': return startsWith(bytes, '\xff\xd8\xff') ? declared : null
    case 'image/webp': return startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8) ? declared : null
    case 'application/pdf': return startsWith(bytes, '%PDF-') ? declared : null
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': return startsWith(bytes, 'PK\x03\x04') ? declared : null
    case 'video/mp4': return startsWith(bytes, 'ftyp', 4) ? declared : null
    case 'video/webm': return startsWith(bytes, '\x1a\x45\xdf\xa3') ? declared : null
    case 'text/plain':
      if (bytes.includes(0)) return null
      try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return declared } catch { return null }
    default: return null
  }
}

export type PublishedRow = {
  id: number; title: string; description: string; organisation: string; category: string; incident_date: string; city: string; latitude: number | null; longitude: number | null; published_at: string | null
  /** Colonnes ajoutées par la déclaration en étapes ; absentes, elles valent vide (dossiers antérieurs). Listes stockées en JSON. */
  location_type?: string; location_name?: string; keywords?: string; consequences?: string
}
const jsonList = (value: string | undefined): string[] => { try { const parsed: unknown = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [] } catch { return [] } }
/** Type de localisation effectif : les dossiers antérieurs à la déclaration typée ont seulement une ville. */
export const effectiveLocationType = (row: { location_type?: string; city: string }): LocationType | '' => row.location_type && isLocationType(row.location_type) ? row.location_type : row.city ? 'physical' : ''
export type PublicEvent = { date: string; kind: string }

/**
 * Projection publique d'un dossier publié. Seuls les champs relus par la modération sont exposés :
 * ni propriétaire, ni pièces privées, ni description des événements (seulement leur type et leur date),
 * ni adresse (postale ou web), heure, précisions de lieu, conséquences détaillées, attentes ou démarches décrites.
 */
export function toPublicDossier(row: PublishedRow, events: PublicEvent[], evidenceCount: number, publicEvidence: PublicEvidence[] = []): Dossier {
  const publicationDate = (row.published_at ?? '').slice(0, 10)
  const timeline = events.filter(e => e.kind !== 'fait' && isEventKind(e.kind)).sort((a, b) => a.date.localeCompare(b.date))
  const first = (kind: EventKind) => timeline.find(e => e.kind === kind)?.date ?? null
  const firstResponseDate = first('reponse'), resolutionDate = first('resolution')
  const locationType = effectiveLocationType(row)
  const located = locationType === 'physical' && row.city !== ''
  const online = locationType === 'digital'
  const geography: Dossier['geography'] = { country: online ? null : 'France', region: null, city: located ? row.city : null, postalCode: null, latitude: located ? row.latitude : null, longitude: located ? row.longitude : null, precision: located ? 'city' : 'unknown', type: located ? 'physical' : online ? 'online' : 'unknown' }
  const location = located ? row.city : online ? `En ligne${row.location_name ? ` · ${row.location_name}` : ''}` : locationType === 'other' ? 'Lieu non applicable' : 'Lieu non renseigné'
  const base: Dossier = {
    slug: `${row.id}-${slugify(row.title)}`, organisation: row.organisation, initials: row.organisation.slice(0, 2).toUpperCase(), organisationSlug: slugify(row.organisation),
    category: row.category, title: row.title, excerpt: row.description.length > 200 ? `${row.description.slice(0, 199)}…` : row.description,
    publicationDate, incidentDate: row.incident_date || null, firstResponseDate, resolutionDate, geography,
    evidence: evidenceCount > 0 ? 'available' : 'unavailable', evidenceCount, publicEvidence,
    keywords: jsonList(row.keywords), consequences: jsonList(row.consequences),
    onlineService: online && row.location_name ? { name: row.location_name } : null,
    statusHistory: timeline.map(e => ({ status: eventKindLabels[e.kind as EventKind], date: e.date })),
    status: resolutionDate ? 'Résolu' : firstResponseDate ? 'Réponse reçue' : 'Sans réponse',
    supports: 0, fucks: 0, narrative: row.description.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean),
    date: publicationDate ? formatDate(publicationDate) : '', location,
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
