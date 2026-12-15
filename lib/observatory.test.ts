import { describe, expect, it } from 'vitest'
import type { Dossier } from '@/lib/demo-data'
import { filterDossiers, filterUrl, groupBy, groupByEach, monthRange, parseBbox, parseFilters, publicCoordinates, publicDossier, type Filters } from '@/lib/observatory'

function dossier(overrides: Partial<Dossier> = {}, geography: Partial<Dossier['geography']> = {}): Dossier {
  return {
    slug: 'exemple', organisation: 'NovaTélécom', initials: 'NT', organisationSlug: 'novatelecom', category: 'Télécommunications',
    title: 'Un remboursement promis', excerpt: 'Trois relances sans réponse.', publicationDate: '2026-11-12',
    incidentDate: null, firstResponseDate: null, resolutionDate: null, evidence: 'unavailable', statusHistory: [],
    status: 'Sans réponse', supports: 0, fucks: 0, narrative: [], date: '12 novembre 2026', location: 'Lyon, France', keywords: [], consequences: [], evidenceCount: 0, publicEvidence: [], onlineService: null,
    ...overrides,
    geography: { country: 'France', region: 'Auvergne-Rhône-Alpes', city: 'Lyon', postalCode: '69001', latitude: 45.764, longitude: 4.836, precision: 'city', type: 'physical', ...geography },
  }
}

const noFilters: Filters = parseFilters({})

describe('parseFilters', () => {
  it('keeps string values and defaults missing or repeated params to an empty string', () => {
    const filters = parseFilters({ q: 'remboursement', statut: ['Sans réponse', 'Résolu'], inconnu: 'x' })
    expect(filters.q).toBe('remboursement')
    expect(filters.statut).toBe('')
    expect(filters.lieu).toBe('')
    expect(filters).not.toHaveProperty('inconnu')
  })
})

describe('parseBbox', () => {
  it('returns west, south, east, north as numbers', () => {
    expect(parseBbox('-1.5,43.2,7.25,49')).toEqual([-1.5, 43.2, 7.25, 49])
  })

  it.each(['', '1,2,3', '1,2,3,4,5', '1,2,abc,4', '1,2,Infinity,4'])('rejects %j', bbox => {
    expect(parseBbox(bbox)).toBeNull()
  })
})

describe('monthRange', () => {
  it('covers the whole month, including leap-year February', () => {
    expect(monthRange('2028-02', noFilters)).toEqual({ debut: '2028-02-01', fin: '2028-02-29' })
    expect(monthRange('2026-02', noFilters)).toEqual({ debut: '2026-02-01', fin: '2026-02-28' })
    expect(monthRange('2026-12', noFilters)).toEqual({ debut: '2026-12-01', fin: '2026-12-31' })
  })

  it('narrows the month to the active date filters', () => {
    expect(monthRange('2026-11', { ...noFilters, debut: '2026-11-10', fin: '2026-11-20' })).toEqual({ debut: '2026-11-10', fin: '2026-11-20' })
    expect(monthRange('2026-11', { ...noFilters, debut: '2026-10-01', fin: '2026-12-31' })).toEqual({ debut: '2026-11-01', fin: '2026-11-30' })
  })
})

describe('publicCoordinates', () => {
  it('rounds physical city or region coordinates to one decimal as [longitude, latitude]', () => {
    expect(publicCoordinates(dossier())).toEqual([4.8, 45.8])
    expect(publicCoordinates(dossier({}, { precision: 'region' }))).toEqual([4.8, 45.8])
  })

  it.each([
    ['online dossiers', { type: 'online' as const }],
    ['unknown precision', { precision: 'unknown' as const }],
    ['missing latitude', { latitude: null }],
    ['missing longitude', { longitude: null }],
  ])('hides %s', (_, geography) => {
    expect(publicCoordinates(dossier({}, geography))).toBeNull()
  })
})

describe('publicDossier', () => {
  it('never exposes the postal code or exact coordinates', () => {
    expect(publicDossier(dossier()).geography).toMatchObject({ postalCode: null, longitude: 4.8, latitude: 45.8 })
    expect(publicDossier(dossier({}, { type: 'online' })).geography).toMatchObject({ postalCode: null, longitude: null, latitude: null })
  })
})

describe('filterDossiers', () => {
  const lyon = dossier({ slug: 'lyon', title: 'Remboursement ÉCHOUÉ', publicationDate: '2026-11-12', supports: 3, keywords: ['guichet', 'résiliation'], consequences: ['Perte financière'] })
  const online = dossier({ slug: 'online', organisation: 'Banque', publicationDate: '2026-09-01', fucks: 2, keywords: ['appli'], consequences: ['Perte de temps', 'Perte financière'], onlineService: { name: 'Appli Banque', url: null } }, { type: 'online', city: null, region: null, latitude: null, longitude: null, precision: 'unknown' })
  const items = [lyon, online]
  const slugs = (f: Partial<Filters>, ignoreBounds?: boolean) => filterDossiers(items, { ...noFilters, ...f }, ignoreBounds).map(d => d.slug)

  it('returns everything without filters', () => {
    expect(slugs({})).toEqual(['lyon', 'online'])
  })

  it('searches title, organisation and excerpt case-insensitively', () => {
    expect(slugs({ q: 'échoué' })).toEqual(['lyon'])
    expect(slugs({ q: 'banque' })).toEqual(['online'])
  })

  it('searches keywords too', () => {
    expect(slugs({ q: 'guichet' })).toEqual(['lyon'])
  })

  it('filters by keyword, ignoring case and accents', () => {
    expect(slugs({ motcle: 'Resiliation' })).toEqual(['lyon'])
    expect(slugs({ motcle: 'inconnu' })).toEqual([])
  })

  it('filters by consequence', () => {
    expect(slugs({ consequence: 'Perte financière' })).toEqual(['lyon', 'online'])
    expect(slugs({ consequence: 'Perte de temps' })).toEqual(['online'])
  })

  it('matches the online service in places', () => {
    expect(slugs({ lieu: 'appli banque' })).toEqual(['online'])
  })

  it('applies inclusive publication date bounds', () => {
    expect(slugs({ debut: '2026-11-12' })).toEqual(['lyon'])
    expect(slugs({ fin: '2026-09-01' })).toEqual(['online'])
  })

  it('matches places, including online dossiers', () => {
    expect(slugs({ lieu: 'lyon' })).toEqual(['lyon'])
    expect(slugs({ lieu: 'en ligne' })).toEqual(['online'])
  })

  it('filters by engagement type', () => {
    expect(slugs({ engagement: 'soutiens' })).toEqual(['lyon'])
    expect(slugs({ engagement: 'experiences' })).toEqual(['online'])
  })

  it('keeps only located dossiers inside a valid bounding box', () => {
    expect(slugs({ bbox: '4,45,5,46' })).toEqual(['lyon'])
    expect(slugs({ bbox: '0,0,1,1' })).toEqual([])
  })

  it('ignores the bounding box when it is invalid or explicitly ignored', () => {
    expect(slugs({ bbox: '4,45,5' })).toEqual(['lyon', 'online'])
    expect(slugs({ bbox: '0,0,1,1' }, true)).toEqual(['lyon', 'online'])
  })
})

describe('filterUrl', () => {
  it('serialises non-empty filters in a stable order and applies changes', () => {
    const filters = { ...noFilters, q: 'banque', statut: 'Résolu' }
    expect(filterUrl('/dossiers', filters)).toBe('/dossiers?q=banque&statut=R%C3%A9solu')
    expect(filterUrl('/dossiers', filters, { statut: '', lieu: 'Lyon' })).toBe('/dossiers?q=banque&lieu=Lyon')
    expect(filterUrl('/map', noFilters)).toBe('/map')
  })
})

describe('groupBy', () => {
  it('counts by key, most frequent first, then alphabetically in French', () => {
    const items = [dossier({ status: 'Résolu' }), dossier({ status: 'Ouvert' }), dossier({ status: 'Éteint' }), dossier({ status: 'Ouvert' })]
    expect(groupBy(items, d => d.status)).toEqual([{ name: 'Ouvert', count: 2 }, { name: 'Éteint', count: 1 }, { name: 'Résolu', count: 1 }])
  })
})

describe('groupByEach', () => {
  it('counts every value of a list once per dossier, ignoring duplicates in a dossier', () => {
    const items = [dossier({ keywords: ['retard', 'Retard', 'guichet'] }), dossier({ keywords: ['retard'] }), dossier({ keywords: [] })]
    expect(groupByEach(items, d => d.keywords)).toEqual([{ name: 'retard', count: 2 }, { name: 'guichet', count: 1 }])
  })
})
