// @vitest-environment node
import '@/test/server-env'
import { describe, expect, it } from 'vitest'
import db, { passwordHash } from '@/lib/server/db'
import {
  addEvent, addEvidence, addLink, CaseServiceError, createCase, finalizeCase, getCase, getEvidenceFile, listCategories, listEvents, listEvidence, listOrganizations,
  moderateCase, removeEvent, removeEvidence, searchOwnCases, setEvidenceVisibility, submitCase, updateCase, type Actor,
} from '@/lib/server/cases'
import { proposeOrganisation, rejectOrganisation } from '@/lib/server/organisations'
import { emptyDraft, savablePayload } from '@/lib/declaration'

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
    db.prepare("INSERT INTO organisations (name,status) VALUES (?,'validated')").run('Régie fictive')
    expect(listOrganizations('regie')).toEqual(['Régie fictive'])
    expect(listCategories()).toContain('Service public')
  })
})

const text = (value: string) => new TextEncoder().encode(value)
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])

describe('declaration in steps', () => {
  const organisation = proposeOrganisation(alice, { name: 'Organisme de la déclaration' }).organisation
  const declaration = { organisation_id: String(organisation.id), category: 'Accessibilité', incident_date: '2026-12-01', location_type: 'digital', location_name: 'Appli fictive', title: 'Titre', description: 'Faits.' }

  it('saves the extended fields and increments the revision on each save', () => {
    const created = createCase(alice, {})
    const saved = updateCase(alice, created.id, { ...declaration, incident_time: '08:15', keywords: ['appli', 'Appli'], steps_taken: 'Appel au service client.' }, { expectedRevision: created.revision })
    expect(saved).toMatchObject({ organisation: 'Organisme de la déclaration', organisation_id: organisation.id, incident_time: '08:15', keywords: ['appli'], location_type: 'digital', revision: created.revision + 1 })
  })

  it('refuses a save based on an outdated revision, so another tab cannot be silently overwritten', () => {
    const created = createCase(alice, {})
    updateCase(alice, created.id, { title: 'Onglet A' }, { expectedRevision: 0 })
    expect(code(() => updateCase(alice, created.id, { title: 'Onglet B' }, { expectedRevision: 0 }))).toBe('CONFLICT')
    expect(getCase(alice, created.id).title).toBe('Onglet A')
  })

  it('keeps an organisation missing from the catalogue when the web declaration saves another field', () => {
    const created = createCase(alice, { ...complete, organisation: 'Société Hors Catalogue' })
    expect(created).toMatchObject({ organisation: 'Société Hors Catalogue', organisation_id: null })
    // What the browser sends: every field of the draft, and an empty catalogue entry.
    const { payload } = savablePayload({ ...emptyDraft, title: 'Titre corrigé', organisation: created.organisation, organisation_id: null })
    expect(updateCase(alice, created.id, payload)).toMatchObject({ title: 'Titre corrigé', organisation: 'Société Hors Catalogue', organisation_id: null })
    expect(updateCase(alice, created.id, { organisation_id: '' }).organisation).toBe('Société Hors Catalogue')
    expect(updateCase(alice, created.id, { ...payload, organisation_id: String(organisation.id) })).toMatchObject({ organisation: 'Organisme de la déclaration', organisation_id: organisation.id })
  })

  it('still unlinks a catalogue organisation when asked to', () => {
    const created = createCase(alice, declaration)
    expect(updateCase(alice, created.id, { organisation_id: '' })).toMatchObject({ organisation: '', organisation_id: null })
  })

  it('keeps only consequences offered by the administration, plus those the dossier already had', () => {
    const created = createCase(alice, {})
    expect(updateCase(alice, created.id, { consequences: ['Perte de temps', 'Valeur inventée'] }).consequences).toEqual(['Perte de temps'])
    db.prepare('DELETE FROM consequences WHERE name=?').run('Perte de temps')
    expect(updateCase(alice, created.id, { consequences: ['Perte de temps'] }).consequences).toEqual(['Perte de temps'])
    db.prepare('INSERT INTO consequences (name) VALUES (?)').run('Perte de temps')
  })

  it('finalizes a complete declaration into a private dossier: neither submitted nor published', () => {
    const incomplete = createCase(alice, { title: 'Incomplet' })
    try { finalizeCase(alice, incomplete.id); expect.unreachable() } catch (error) {
      expect(error).toMatchObject({ code: 'INCOMPLETE_CASE' })
      expect((error as CaseServiceError).details.map(d => d.field)).toEqual(['organisation_id', 'category', 'incident_date', 'location_type', 'description'])
    }
    const created = createCase(alice, declaration)
    expect(finalizeCase(alice, created.id)).toMatchObject({ status: 'private', published_at: null })
    expect(searchOwnCases(bob).map(c => c.id)).not.toContain(created.id)
    expect(submitCase(alice, created.id).status).toBe('submitted')
  })
})

describe('evidence privacy', () => {
  it('returns plain objects, which React can pass to client components', () => {
    const { id } = createCase(alice, {})
    const added = addEvidence(alice, id, { name: 'note.txt', declaredType: 'text/plain', content: new TextEncoder().encode('texte') })
    for (const item of [added, ...listEvidence(alice, id)]) expect(Object.getPrototypeOf(item)).toBe(Object.prototype)
  })

  it('accepts links and videos, private by default', () => {
    const created = createCase(alice, {})
    const link = addLink(alice, created.id, { url: 'https://exemple.test/article', name: '' })
    const video = addEvidence(alice, created.id, { name: 'film.mp4', declaredType: 'video/mp4', content: new Uint8Array([0, 0, 0, 0x18, ...text('ftypmp42')]) })
    expect(link).toMatchObject({ kind: 'link', name: 'exemple.test', visibility: 'private' })
    expect(video).toMatchObject({ kind: 'file', mime: 'video/mp4', visibility: 'private' })
    expect(code(() => addLink(alice, created.id, { url: 'javascript:alert(1)', name: '' }))).toBe('VALIDATION_ERROR')
  })

  it('attaches an anonymised version to an original, which stays private and cannot be made public', () => {
    const created = createCase(alice, {})
    const original = addEvidence(alice, created.id, { name: 'capture.png', declaredType: 'image/png', content: png })
    setEvidenceVisibility(alice, created.id, original.id, 'public')
    const version = addEvidence(alice, created.id, { name: 'capture-floutee.png', declaredType: 'image/png', content: png, originalId: original.id })
    const files = listEvidence(alice, created.id)
    expect(files.find(f => f.id === original.id)).toMatchObject({ visibility: 'private' })
    expect(files.find(f => f.id === version.id)).toMatchObject({ original_id: original.id, visibility: 'private' })
    expect(code(() => setEvidenceVisibility(alice, created.id, original.id, 'public'))).toBe('VALIDATION_ERROR')
    setEvidenceVisibility(alice, created.id, version.id, 'public')
    expect(code(() => addEvidence(alice, created.id, { name: 'v.png', declaredType: 'image/png', content: png, originalId: version.id }))).toBe('VALIDATION_ERROR')
  })

  it('replaces a file in place, which makes it private again', () => {
    const created = createCase(alice, {})
    const file = addEvidence(alice, created.id, { name: 'a.txt', declaredType: 'text/plain', content: text('a') })
    setEvidenceVisibility(alice, created.id, file.id, 'public')
    const replaced = addEvidence(alice, created.id, { name: 'b.txt', declaredType: 'text/plain', content: text('b'), replacesId: file.id })
    expect(replaced).toMatchObject({ id: file.id, name: 'b.txt', visibility: 'private' })
    expect(listEvidence(alice, created.id)).toHaveLength(1)
  })

  it('serves a file to the public only when it is marked public and its dossier is published', () => {
    const created = createCase(alice, complete)
    const kept = addEvidence(alice, created.id, { name: 'prive.txt', declaredType: 'text/plain', content: text('privé') })
    const shared = addEvidence(alice, created.id, { name: 'public.txt', declaredType: 'text/plain', content: text('public') })
    setEvidenceVisibility(alice, created.id, shared.id, 'public')
    expect(code(() => getEvidenceFile(null, shared.id))).toBe('NOT_FOUND')
    submitCase(alice, created.id)
    moderateCase(admin, created.id, 'approve', '')
    expect(getEvidenceFile(null, shared.id).name).toBe('public.txt')
    expect(code(() => getEvidenceFile(null, kept.id))).toBe('NOT_FOUND')
    expect(code(() => getEvidenceFile(bob, kept.id))).toBe('NOT_FOUND')
    expect(getEvidenceFile(alice, kept.id).name).toBe('prive.txt')
  })

  it('removes an original together with its anonymised version', () => {
    const created = createCase(alice, {})
    const original = addEvidence(alice, created.id, { name: 'o.png', declaredType: 'image/png', content: png })
    addEvidence(alice, created.id, { name: 'v.png', declaredType: 'image/png', content: png, originalId: original.id })
    removeEvidence(alice, created.id, original.id)
    expect(listEvidence(alice, created.id)).toEqual([])
  })
})

describe('organisation rejected by the administration', () => {
  /** A complete declaration whose organisation is rejected once `reached` that status. */
  function withRejected(name: string, reached: 'draft' | 'submitted') {
    const { id } = proposeOrganisation(alice, { name }).organisation
    const created = createCase(alice, { ...complete, location_type: 'physical', organisation: undefined, organisation_id: String(id) })
    if (reached === 'submitted') submitCase(alice, created.id)
    rejectOrganisation(admin, id)
    return created.id
  }
  const refusal = (run: () => unknown) => { try { run() } catch (error) { if (error instanceof CaseServiceError) return { code: error.code, fields: error.details.map(d => d.field) }; throw error } return null }

  it('blocks finalization, submission and publication alike', () => {
    const draft = withRejected('Rejeté avant soumission', 'draft')
    expect(refusal(() => finalizeCase(alice, draft))).toEqual({ code: 'INCOMPLETE_CASE', fields: ['organisation_id'] })
    expect(refusal(() => submitCase(alice, draft))).toEqual({ code: 'INCOMPLETE_CASE', fields: ['organisation'] })
    const submitted = withRejected('Rejeté pendant l’examen', 'submitted')
    expect(refusal(() => moderateCase(admin, submitted, 'approve', ''))).toEqual({ code: 'INCOMPLETE_CASE', fields: ['organisation'] })
    expect(getCase(admin, submitted)).toMatchObject({ status: 'submitted', published_at: null })
  })

  it('cannot be brought back by writing its name', () => {
    const id = withRejected('Nom Rejeté', 'draft')
    updateCase(alice, id, { organisation: 'Autre nom' })
    expect(updateCase(alice, id, { organisation: 'nom rejeté' })).toMatchObject({ organisation: 'nom rejeté', organisation_id: null })
    expect(refusal(() => submitCase(alice, id))).toEqual({ code: 'INCOMPLETE_CASE', fields: ['organisation'] })
  })

  it('lets moderation refuse the case, or publish it once the organisation is corrected', () => {
    expect(moderateCase(admin, withRejected('Rejeté puis refusé', 'submitted'), 'reject', 'Organisme à corriger.').status).toBe('rejected')
    const id = withRejected('Rejeté puis corrigé', 'submitted')
    updateCase(admin, id, { organisation: 'Transports fictifs' })
    expect(moderateCase(admin, id, 'approve', '').status).toBe('published')
  })
})
