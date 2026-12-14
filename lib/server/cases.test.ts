// @vitest-environment node
import '@/test/server-env'
import { describe, expect, it } from 'vitest'
import db, { passwordHash } from '@/lib/server/db'
import {
  addEvent, addEvidence, CaseServiceError, createCase, getCase, getEvidenceFile, listCategories, listEvents, listEvidence, listOrganizations,
  moderateCase, removeEvent, searchOwnCases, submitCase, updateCase, type Actor,
} from '@/lib/server/cases'

function newUser(email: string, role: 'user' | 'admin' = 'user'): Actor {
  const { lastInsertRowid } = db.prepare('INSERT INTO users (email,password,role) VALUES (?,?,?)').run(email, passwordHash('password-test-local'), role)
  return { userId: Number(lastInsertRowid), isAdmin: role === 'admin' }
}
const alice = newUser('alice@example.test'), bob = newUser('bob@example.test'), admin = newUser('moderator@example.test', 'admin')
const complete = { title: 'Ascenseur hors service', description: 'Récit fictif.', organisation: 'Transports fictifs', category: 'Accessibilité', incident_date: '2026-12-11', city: 'Clichy', latitude: '48.9', longitude: '2.32' }
const code = (run: () => unknown) => { try { run() } catch (error) { if (error instanceof CaseServiceError) return error.code; throw error } return null }

describe('case service', () => {
  it('creates an incomplete draft', () => {
    const created = createCase(alice, { title: 'Seulement un titre' })
    expect(created).toMatchObject({ owner_id: alice.userId, title: 'Seulement un titre', status: 'draft', published_at: null })
  })

  it('creates a case with its timeline in one transaction, and rolls back on an invalid event', () => {
    const created = createCase(alice, complete, [{ date: '2026-12-11', kind: 'fait', description: 'Constat.' }, { date: '2026-12-12', kind: 'demarche', description: 'Réclamation.' }])
    expect(listEvents(alice, created.id).map(e => e.kind)).toEqual(['fait', 'demarche'])
    const before = searchOwnCases(alice).length
    expect(code(() => createCase(alice, complete, [{ date: '2026-12-11', kind: 'inconnu', description: 'x' }]))).toBe('VALIDATION_ERROR')
    expect(searchOwnCases(alice)).toHaveLength(before)
  })

  it('isolates accounts: another contributor cannot see or change a case', () => {
    const created = createCase(alice, complete)
    expect(code(() => getCase(bob, created.id))).toBe('NOT_FOUND')
    expect(code(() => updateCase(bob, created.id, { title: 'x' }))).toBe('NOT_FOUND')
    expect(code(() => addEvent(bob, created.id, { date: '2026-12-11', kind: 'fait', description: 'x' }))).toBe('NOT_FOUND')
    expect(searchOwnCases(bob).map(c => c.id)).not.toContain(created.id)
  })

  it('updates only the given fields and validates the result', () => {
    const created = createCase(alice, complete)
    expect(updateCase(alice, created.id, { title: 'Nouveau titre' })).toMatchObject({ title: 'Nouveau titre', city: 'Clichy', latitude: 48.9 })
    expect(code(() => updateCase(alice, created.id, { incident_date: '2026-02-31' }))).toBe('VALIDATION_ERROR')
  })

  it('submits only complete cases, then freezes them for their owner, and never publishes', () => {
    const draft = createCase(alice, { title: 'Incomplet' })
    expect(code(() => submitCase(alice, draft.id))).toBe('INCOMPLETE_CASE')
    const created = createCase(alice, complete)
    expect(submitCase(alice, created.id)).toMatchObject({ status: 'submitted', published_at: null })
    expect(code(() => updateCase(alice, created.id, { title: 'x' }))).toBe('INVALID_TRANSITION')
    expect(code(() => submitCase(alice, created.id))).toBe('INVALID_TRANSITION')
  })

  it('reserves moderation to administrators', () => {
    const created = submitCase(alice, createCase(alice, complete).id)
    expect(code(() => moderateCase(alice, created.id, 'approve', ''))).toBe('FORBIDDEN')
    expect(code(() => moderateCase(admin, created.id, 'reject', ''))).toBe('VALIDATION_ERROR')
    expect(moderateCase(admin, created.id, 'approve', '')).toMatchObject({ status: 'published' })
  })

  it('stores evidence privately after checking its content', () => {
    const created = createCase(alice, complete)
    const file = addEvidence(alice, created.id, { name: '../preuve.txt', declaredType: 'text/plain', content: new TextEncoder().encode('pièce') })
    expect(file).toMatchObject({ name: '.._preuve.txt', mime: 'text/plain' })
    expect(listEvidence(alice, created.id)).toHaveLength(1)
    expect(code(() => addEvidence(alice, created.id, { name: 'x.png', declaredType: 'image/png', content: new TextEncoder().encode('<svg/>') }))).toBe('UNSUPPORTED_FILE')
    expect(code(() => addEvidence(alice, created.id, { name: 'x.txt', declaredType: 'text/plain', content: new Uint8Array(11) }, 10))).toBe('FILE_TOO_LARGE')
    expect(code(() => getEvidenceFile(bob, file.id))).toBe('NOT_FOUND')
    expect(getEvidenceFile(admin, file.id).name).toBe('.._preuve.txt')
  })

  it('removes timeline events of an editable case only', () => {
    const created = createCase(alice, complete)
    const event = addEvent(alice, created.id, { date: '2026-12-11', kind: 'reponse', description: 'Réponse.' })
    removeEvent(alice, created.id, event.id)
    expect(listEvents(alice, created.id)).toEqual([])
    expect(code(() => removeEvent(alice, created.id, event.id))).toBe('NOT_FOUND')
  })

  it('searches own cases by text and status', () => {
    const created = createCase(alice, { ...complete, title: 'Recherche 100% unique' })
    expect(searchOwnCases(alice, { query: '100%' }).map(c => c.id)).toEqual([created.id])
    expect(searchOwnCases(alice, { status: 'published' }).every(c => c.status === 'published')).toBe(true)
  })

  it('lists reference data with accent-insensitive filtering', () => {
    db.prepare('INSERT OR IGNORE INTO organisations (name) VALUES (?)').run('Régie fictive')
    expect(listOrganizations('regie')).toEqual(['Régie fictive'])
    expect(listCategories()).toContain('Service public')
  })
})
