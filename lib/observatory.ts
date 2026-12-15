import type { Dossier } from '@/lib/demo-data'
import { fold, sameKeyword } from '@/lib/text'

export type SearchParams = Record<string, string | string[] | undefined>
export type Filters = { q: string; debut: string; fin: string; organisation: string; categorie: string; consequence: string; motcle: string; statut: string; lieu: string; preuve: string; engagement: string; bbox: string }
export const filterKeys = ['q', 'debut', 'fin', 'organisation', 'categorie', 'consequence', 'motcle', 'statut', 'lieu', 'preuve', 'engagement', 'bbox'] as const
export function parseFilters(params: SearchParams): Filters {
  return Object.fromEntries(filterKeys.map(key => [key, typeof params[key] === 'string' ? params[key] : ''])) as Filters
}
export function publicCoordinates(d: Dossier): [number, number] | null {
  const g = d.geography
  if (g.type !== 'physical' || !['city', 'region'].includes(g.precision) || g.latitude === null || g.longitude === null) return null
  return [Math.round(g.longitude * 10) / 10, Math.round(g.latitude * 10) / 10]
}
export function publicDossier(d: Dossier): Dossier {
  const coordinates = publicCoordinates(d)
  return { ...d, geography: { ...d.geography, postalCode: null, longitude: coordinates?.[0] ?? null, latitude: coordinates?.[1] ?? null } }
}
export type Bbox = [west: number, south: number, east: number, north: number]
const isBbox = (values: number[]): values is Bbox => values.length === 4 && values.every(Number.isFinite)
export function parseBbox(bbox: string): Bbox | null {
  const values = bbox.split(',').map(Number)
  return bbox !== '' && isBbox(values) ? values : null
}
export function monthRange(month: string, filters: Filters) {
  const year = Number(month.slice(0, 4)); const m = Number(month.slice(5, 7)); const start = `${month}-01`; const end = `${month}-${String(new Date(Date.UTC(year, m, 0)).getUTCDate()).padStart(2, '0')}`
  return { debut: filters.debut && filters.debut > start ? filters.debut : start, fin: filters.fin && filters.fin < end ? filters.fin : end }
}
export function filterDossiers(items: Dossier[], f: Filters, ignoreBounds = false) {
  const bounds = parseBbox(f.bbox)
  const search = (s: string) => s.toLocaleLowerCase('fr')
  return items.filter(d => {
    const g = d.geography
    const geo = [g.city, g.region, g.country, g.postalCode, g.type === 'online' ? 'En ligne' : '', d.onlineService?.name ?? '', g.type === 'unknown' || (!g.city && g.type !== 'online') ? 'Non renseigné' : ''].filter(Boolean).join(' ')
    const coordinates = publicCoordinates(d)
    const matchesBounds = bounds === null || ignoreBounds || (coordinates !== null && coordinates[0] >= bounds[0] && coordinates[1] >= bounds[1] && coordinates[0] <= bounds[2] && coordinates[1] <= bounds[3])
    return (!f.q || search(`${d.title} ${d.organisation} ${d.excerpt} ${d.keywords.join(' ')}`).includes(search(f.q))) && (!f.motcle || d.keywords.some(k => sameKeyword(k, f.motcle))) && (!f.consequence || d.consequences.includes(f.consequence)) && (!f.debut || d.publicationDate >= f.debut) && (!f.fin || d.publicationDate <= f.fin) && (!f.organisation || d.organisation === f.organisation) && (!f.categorie || d.category === f.categorie) && (!f.statut || d.status === f.statut) && (!f.lieu || search(geo).includes(search(f.lieu))) && (!f.preuve || d.evidence === f.preuve) && (!f.engagement || (f.engagement === 'soutiens' ? d.supports > 0 : f.engagement === 'experiences' ? d.fucks > 0 : true)) && matchesBounds
  })
}
export function filterUrl(path: string, filters: Filters, changes: Partial<Filters> = {}) {
  const next = { ...filters, ...changes }
  const params = new URLSearchParams()
  filterKeys.forEach(key => { if (next[key]) params.set(key, next[key]) })
  const query = params.toString()
  return `${path}${query ? `?${query}` : ''}`
}
export function groupBy(items: Dossier[], key: (item: Dossier) => string) {
  const counts = new Map<string, number>()
  items.forEach(item => { const name = key(item); counts.set(name, (counts.get(name) || 0) + 1) })
  return Array.from(counts, ([name, count]) => ({ name, count })).sort ( (a,b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'))
}
/** Comme groupBy, pour une liste de valeurs par dossier (mots-clés, conséquences) : chaque valeur compte une fois par dossier. */
export function groupByEach(items: Dossier[], values: (item: Dossier) => string[]) {
  const counts = new Map<string, { name: string; count: number }>()
  for (const item of items) {
    const seen = new Set<string>()
    for (const raw of values(item)) {
      const name = raw.trim(), key = fold(name)
      if (!name || seen.has(key)) continue
      seen.add(key)
      const entry = counts.get(key)
      if (entry) entry.count++; else counts.set(key, { name, count: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'))
}
