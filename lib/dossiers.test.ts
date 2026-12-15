import { describe, expect, it } from 'vitest'
import {
  adminCanEdit, detectEvidenceType, evidenceLimit, missingForFinalization, missingForSubmission, moderationTarget, normalizeKeywords, ownerCanEdit, parseDossierInput,
  parseEventInput, prepareXMessage, slugify, suggestKeywords, toPublicDossier, type FinalizationInput, type PublishedRow,
} from '@/lib/dossiers'

const valid = { title: 'Titre', description: 'Récit', organisation: 'Org', category: 'Cat', incident_date: '2026-01-02', city: 'Paris', latitude: '48.8566', longitude: '2.3522' }

describe('parseDossierInput', () => {
  it('accepts a complete draft and converts coordinates', () => {
    const result = parseDossierInput(valid)
    expect(result).toMatchObject({ ok: true, value: { ...valid, latitude: 48.8566, longitude: 2.3522, location_type: '', keywords: [], consequences: [] } })
  })
  it('accepts an empty draft', () => {
    expect(parseDossierInput({}).ok).toBe(true)
  })
  it.each([
    ['an invalid date', { incident_date: '02/01/2026' }],
    ['an impossible date', { incident_date: '2026-02-31' }],
    ['a latitude out of range', { latitude: '91' }],
    ['a latitude without longitude', { latitude: '48', longitude: '' }],
    ['a non-numeric longitude', { longitude: 'abc' }],
    ['a title too long', { title: 'x'.repeat(201) }],
    ['an invalid time', { incident_time: '25:00' }],
    ['an unknown location type', { location_type: 'moon' }],
    ['a URL that is not http(s)', { location_url: 'javascript:alert(1)' }],
  ])('rejects %s', (_, change) => {
    expect(parseDossierInput({ ...valid, ...change }).ok).toBe(false)
  })
})

describe('parseDossierInput, extended declaration fields', () => {
  it('accepts a time, a typed location, keywords and consequences, deduplicating keywords', () => {
    const result = parseDossierInput({ incident_time: '09:30', location_type: 'digital', location_name: 'Appli fictive', location_url: 'https://exemple.test/app', keywords: ['Remboursement', 'remboursement ', 'Résiliation'], consequences: ['Perte financière', 'Perte financière'] })
    expect(result).toMatchObject({ ok: true, value: { incident_time: '09:30', location_type: 'digital', location_url: 'https://exemple.test/app', keywords: ['Remboursement', 'Résiliation'], consequences: ['Perte financière'] } })
  })
})

describe('missingForFinalization', () => {
  const complete: FinalizationInput = { organisation_id: 1, category: 'Cat', incident_date: '2026-01-02', location_type: 'physical', city: 'Paris', location_name: '', title: 'T', description: 'D' }
  it('is empty for a complete declaration', () => {
    expect(missingForFinalization(complete)).toEqual([])
  })
  it('names each missing field with its step', () => {
    expect(missingForFinalization({ ...complete, organisation_id: null, title: ' ', location_type: '' }).map(m => [m.field, m.step])).toEqual([['organisation_id', 'organisme'], ['location_type', 'incident'], ['title', 'recit']])
  })
  it('requires a city for a physical place and a name for a digital service, but nothing for other locations', () => {
    expect(missingForFinalization({ ...complete, city: '' }).map(m => m.field)).toEqual(['city'])
    expect(missingForFinalization({ ...complete, location_type: 'digital', city: '' }).map(m => m.field)).toEqual(['location_name'])
    expect(missingForFinalization({ ...complete, location_type: 'other', city: '' })).toEqual([])
  })
})

describe('keywords', () => {
  it('normalizes, trims and deduplicates keywords regardless of case and accents', () => {
    expect(normalizeKeywords([' Résiliation ', 'resiliation', '', 'x'.repeat(41), 'Colis'])).toEqual(['Résiliation', 'Colis'])
  })
  it('suggests frequent meaningful words from the narrative, without stop words or existing keywords', () => {
    const text = 'Le remboursement promis après la résiliation. Aucun remboursement reçu, la résiliation reste bloquée et le service client ne répond pas.'
    const suggestions = suggestKeywords(text, ['Résiliation'])
    expect(suggestions[0]).toBe('remboursement')
    expect(suggestions).not.toContain('résiliation')
    expect(suggestions).not.toContain('après')
    expect(suggestions.length).toBeLessThanOrEqual(8)
  })
  it('suggests nothing for an empty narrative', () => {
    expect(suggestKeywords('   ', [])).toEqual([])
  })
})

describe('missingForSubmission', () => {
  it('lists every required field left empty', () => {
    expect(missingForSubmission({ title: 'T', description: '', organisation: '', category: 'C', incident_date: '' })).toEqual(['la description', 'l’organisme', 'la date'])
  })
  it('is empty for a complete dossier', () => {
    expect(missingForSubmission(valid)).toEqual([])
  })
})

describe('editing and moderation rules', () => {
  it('lets the owner edit drafts and rejected dossiers only', () => {
    expect(['draft', 'private', 'submitted', 'published', 'rejected'].filter(ownerCanEdit)).toEqual(['draft', 'private', 'rejected'])
  })
  it('lets an administrator edit dossiers under review or published only', () => {
    expect(['draft', 'private', 'submitted', 'published', 'rejected'].filter(adminCanEdit)).toEqual(['submitted', 'published'])
  })
  it('allows approve and refuse from submitted, and withdrawal from published', () => {
    expect(moderationTarget('submitted', 'approve')).toBe('published')
    expect(moderationTarget('submitted', 'reject')).toBe('rejected')
    expect(moderationTarget('published', 'reject')).toBe('rejected')
    expect(moderationTarget('draft', 'approve')).toBeNull()
    expect(moderationTarget('published', 'approve')).toBeNull()
    expect(moderationTarget('submitted', 'other')).toBeNull()
  })
})

describe('evidence limits', () => {
  it('accepts videos up to 25 MB and other files up to 5 MB', () => {
    expect(evidenceLimit('video/mp4')).toBe(25 * 1024 * 1024)
    expect(evidenceLimit('application/pdf')).toBe(5 * 1024 * 1024)
  })
  it('recognises MP4 and WebM videos by their signature', () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode('ftypmp42')])
    expect(detectEvidenceType(mp4, 'video/mp4')).toBe('video/mp4')
    expect(detectEvidenceType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0]), 'video/webm')).toBe('video/webm')
    expect(detectEvidenceType(new TextEncoder().encode('not a video'), 'video/mp4')).toBeNull()
  })
})

describe('parseEventInput', () => {
  it('accepts a dated response from the organisation', () => {
    expect(parseEventInput({ date: '2026-03-01', kind: 'reponse', description: 'Courrier reçu' })).toEqual({ ok: true, value: { date: '2026-03-01', kind: 'reponse', description: 'Courrier reçu' } })
  })
  it('rejects an unknown kind or an empty description', () => {
    expect(parseEventInput({ date: '2026-03-01', kind: 'autre', description: 'x' }).ok).toBe(false)
    expect(parseEventInput({ date: '2026-03-01', kind: 'fait', description: ' ' }).ok).toBe(false)
  })
})

describe('detectEvidenceType', () => {
  const bytes = (...values: number[]) => new Uint8Array(values)
  it('accepts files whose content matches the declared type', () => {
    expect(detectEvidenceType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), 'image/png')).toBe('image/png')
    expect(detectEvidenceType(bytes(0xff, 0xd8, 0xff, 0xe0), 'image/jpeg')).toBe('image/jpeg')
    expect(detectEvidenceType(new TextEncoder().encode('%PDF-1.7'), 'application/pdf')).toBe('application/pdf')
    expect(detectEvidenceType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '), 'image/webp')).toBe('image/webp')
    expect(detectEvidenceType(bytes(0x50, 0x4b, 0x03, 0x04), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    expect(detectEvidenceType(new TextEncoder().encode('pièce privée'), 'text/plain')).toBe('text/plain')
  })
  it('rejects a disguised file, binary text and unsupported types', () => {
    expect(detectEvidenceType(new TextEncoder().encode('<svg onload=alert(1)>'), 'image/png')).toBeNull()
    expect(detectEvidenceType(bytes(0x00, 0x01), 'text/plain')).toBeNull()
    expect(detectEvidenceType(bytes(0xc3, 0x28), 'text/plain')).toBeNull()
    expect(detectEvidenceType(new TextEncoder().encode('<svg/>'), 'image/svg+xml')).toBeNull()
    expect(detectEvidenceType(new Uint8Array(), 'text/plain')).toBeNull()
  })
})

describe('toPublicDossier', () => {
  const row: PublishedRow = { id: 7, title: 'Le guichet fermé', description: 'Premier paragraphe.\n\nSecond paragraphe.', organisation: 'Service Horizon', category: 'Service public', incident_date: '2026-01-02', city: 'Bordeaux', latitude: 44.8378, longitude: -0.5792, published_at: '2026-03-04' }

  it('exposes only public fields, with rounded coordinates', () => {
    const d = toPublicDossier(row, [], 0)
    expect(d.slug).toBe('7-le-guichet-ferme')
    expect(d.organisationSlug).toBe('service-horizon')
    expect(d.narrative).toEqual(['Premier paragraphe.', 'Second paragraphe.'])
    expect(d.geography).toMatchObject({ city: 'Bordeaux', latitude: 44.8, longitude: -0.6, precision: 'city', type: 'physical', postalCode: null })
    expect(d.publicationDate).toBe('2026-03-04')
    expect(d.evidence).toBe('unavailable')
    expect(d.status).toBe('Sans réponse')
    expect(Object.keys(d)).not.toContain('owner_id')
  })

  it('derives the public status and dates from the chronology, never its descriptions', () => {
    const d = toPublicDossier(row, [{ date: '2026-01-10', kind: 'demarche' }, { date: '2026-02-01', kind: 'reponse' }, { date: '2026-01-20', kind: 'reponse' }], 2)
    expect(d.status).toBe('Réponse reçue')
    expect(d.firstResponseDate).toBe('2026-01-20')
    expect(d.evidence).toBe('available')
    expect(d.statusHistory).toEqual([{ status: 'Démarche ou réclamation', date: '2026-01-10' }, { status: 'Réponse de l’organisme', date: '2026-01-20' }, { status: 'Réponse de l’organisme', date: '2026-02-01' }])
    const resolved = toPublicDossier(row, [{ date: '2026-02-01', kind: 'reponse' }, { date: '2026-02-15', kind: 'resolution' }], 0)
    expect(resolved.status).toBe('Résolu')
    expect(resolved.resolutionDate).toBe('2026-02-15')
  })

  it('handles a dossier without location', () => {
    const d = toPublicDossier({ ...row, city: '', latitude: null, longitude: null }, [], 0)
    expect(d.geography).toMatchObject({ city: null, latitude: null, precision: 'unknown', type: 'unknown' })
    expect(d.location).toBe('Lieu non renseigné')
  })

  it('exposes keywords, consequences, the evidence count and only the evidence marked public', () => {
    const d = toPublicDossier({ ...row, keywords: '["guichet","rendez-vous"]', consequences: '["Perte de temps"]' }, [], 3, [{ id: 9, kind: 'file', name: 'capture-anonymisee.png', mime: 'image/png', url: '' }])
    expect(d).toMatchObject({ keywords: ['guichet', 'rendez-vous'], consequences: ['Perte de temps'], evidenceCount: 3, publicEvidence: [{ id: 9, name: 'capture-anonymisee.png' }] })
  })

  it('places a digital service online, without coordinates, and names it', () => {
    const d = toPublicDossier({ ...row, location_type: 'digital', location_name: 'Appli Horizon', location_url: 'https://horizon.test', city: '' }, [], 0)
    expect(d.geography).toMatchObject({ type: 'online', latitude: null, longitude: null })
    expect(d.location).toBe('En ligne · Appli Horizon')
    expect(d.onlineService).toEqual({ name: 'Appli Horizon', url: 'https://horizon.test' })
  })

  it('never invents a position for an « other » location, even with stale coordinates', () => {
    const d = toPublicDossier({ ...row, location_type: 'other' }, [], 0)
    expect(d.geography).toMatchObject({ type: 'unknown', latitude: null, longitude: null })
    expect(d.location).toBe('Lieu non applicable')
  })
})

describe('prepareXMessage', () => {
  it('names the organisation and the dossier, within the X limit once the link is added', () => {
    expect(prepareXMessage({ title: 'Le guichet fermé', organisation: 'Service Horizon' })).toBe('Dossier de test sur FuckLog — Service Horizon : Le guichet fermé')
    const long = prepareXMessage({ title: 'x'.repeat(400), organisation: 'Org' })
    expect(long.length + 1 + 23).toBeLessThanOrEqual(280)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('slugify', () => {
  it('removes accents and punctuation', () => {
    expect(slugify('  Forma+ : Énergie & Co ')).toBe('forma-energie-co')
  })
})
