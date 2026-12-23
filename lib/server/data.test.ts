// @vitest-environment node
import '@/test/server-env'
import { describe, expect, it } from 'vitest'
import { addEvent, addEvidence, createCase, moderateCase, submitCase, type Actor } from '@/lib/server/cases'
import { publicationPreview, publicDossiers } from '@/lib/server/data'
import db, { passwordHash } from '@/lib/server/db'

function newUser(email: string, role: 'user' | 'admin' = 'user'): Actor {
  const { lastInsertRowid } = db.prepare('INSERT INTO users (email,password,role) VALUES (?,?,?)').run(email, passwordHash('password-test-local'), role)
  return { userId: Number(lastInsertRowid), isAdmin: role === 'admin' }
}
const alice = newUser('alice@example.test'), admin = newUser('moderator@example.test', 'admin')
const published = (id: number) => publicDossiers().find(d => d.slug.startsWith(`${id}-`))

describe('public projection of a stored dossier', () => {
  it.each([['digital', ''], ['physical', 'Clichy']])('never exposes a private field (%s location)', (location_type, city) => {
    const { id } = createCase(alice, {
      title: 'Titre public', description: 'Récit public.', organisation: 'Organisme public', category: 'Services', incident_date: '2026-12-01', location_type, city, location_name: 'Nom du lieu',
      incident_time: '08:15', location_address: 'PRIVE-adresse', location_url: 'https://exemple.test/compte?client=PRIVE-url', location_note: 'PRIVE-note',
      consequences_detail: 'PRIVE-consequences', expectations: 'PRIVE-attentes', steps_taken: 'PRIVE-demarches',
    })
    addEvidence(alice, id, { name: 'PRIVE-piece.txt', declaredType: 'text/plain', content: new TextEncoder().encode('PRIVE-contenu') })
    addEvent(alice, id, { date: '2026-12-02', kind: 'demarche', description: 'PRIVE-evenement' })
    submitCase(alice, id)
    moderateCase(admin, id, 'approve', '')
    const json = JSON.stringify(published(id))
    expect(json).toContain('Titre public')
    for (const secret of ['PRIVE', 'exemple.test', '08:15', 'alice@']) expect(json).not.toContain(secret)
  })
})

describe('preview shown to moderation', () => {
  it('is exactly what the publication exposes, for a case written by an agent', () => {
    const { id } = createCase(alice, { title: 'Dossier d’agent', description: 'Récit.', organisation: 'Société Hors Catalogue', category: 'Transport', incident_date: '2026-12-11', city: 'Clichy', latitude: '48.904497', longitude: '2.321806' },
      [{ date: '2026-12-12', kind: 'demarche', description: 'Note privée.' }])
    addEvidence(alice, id, { name: 'privee.txt', declaredType: 'text/plain', content: new TextEncoder().encode('privée') })
    submitCase(alice, id)
    expect(published(id)).toBeUndefined()
    const preview = publicationPreview(id)
    expect(preview).toMatchObject({ organisation: 'Société Hors Catalogue', location: 'Clichy', geography: { latitude: 48.9, longitude: 2.3, precision: 'city' } })
    moderateCase(admin, id, 'approve', '')
    // Only the publication date is not known beforehand.
    const { publicationDate, date } = published(id)!
    expect({ ...preview, publicationDate, date }).toEqual(published(id))
  })

  it('does not exist for an unknown case', () => { expect(publicationPreview(999999)).toBeNull() })
})
