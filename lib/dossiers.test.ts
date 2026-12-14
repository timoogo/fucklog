import { describe, expect, it } from 'vitest'
import {
  adminCanEdit, detectEvidenceType, missingForSubmission, moderationTarget, ownerCanEdit, parseDossierInput,
  parseEventInput, prepareXMessage, slugify, toPublicDossier, type PublishedRow,
} from '@/lib/dossiers'

const valid = { title: 'Titre', description: 'Récit', organisation: 'Org', category: 'Cat', incident_date: '2026-01-02', city: 'Paris', latitude: '48.8566', longitude: '2.3522' }

describe('parseDossierInput', () => {
  it('accepts a complete draft and converts coordinates', () => {
    const result = parseDossierInput(valid)
    expect(result).toEqual({ ok: true, value: { ...valid, latitude: 48.8566, longitude: 2.3522 } })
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
  ])('rejects %s', (_, change) => {
    expect(parseDossierInput({ ...valid, ...change }).ok).toBe(false)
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
    expect(['draft', 'submitted', 'published', 'rejected'].filter(ownerCanEdit)).toEqual(['draft', 'rejected'])
  })
  it('lets an administrator edit dossiers under review or published only', () => {
    expect(['draft', 'submitted', 'published', 'rejected'].filter(adminCanEdit)).toEqual(['submitted', 'published'])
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
