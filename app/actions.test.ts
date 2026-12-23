// @vitest-environment node
import '@/test/server-env'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => jar.has(name) ? { name, value: jar.get(name) } : undefined,
    set: (name: string, value: string) => { jar.set(name, value) },
    delete: (name: string) => { jar.delete(name) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
/** Like Next.js, `redirect` interrupts the action: the target is read from the thrown error. */
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw new Error(`redirect:${url}`) } }))

import { saveDossier } from '@/app/actions'
import { createSession } from '@/lib/server/auth'
import { addEvent, addEvidence, addLink, createCase, moderateCase, setEvidenceVisibility, submitCase, type Actor } from '@/lib/server/cases'
import db, { passwordHash } from '@/lib/server/db'
import { proposeOrganisation } from '@/lib/server/organisations'

function newUser(email: string, role: 'user' | 'admin' = 'user'): Actor {
  const { lastInsertRowid } = db.prepare('INSERT INTO users (email,password,role) VALUES (?,?,?)').run(email, passwordHash('password-test-local'), role)
  return { userId: Number(lastInsertRowid), isAdmin: role === 'admin' }
}
const alice = newUser('alice@example.test'), bob = newUser('bob@example.test'), admin = newUser('moderator@example.test', 'admin')
const organisation = proposeOrganisation(alice, { name: 'Organisme fictif' }).organisation

/** Every field is filled in; the coordinates are zero, a valid position that must not be mistaken for an empty one. */
const complete = {
  title: 'Titre initial', description: 'Récit initial.\nSecond paragraphe.', organisation_id: String(organisation.id), category: 'Accessibilité', consequences: ['Perte de temps'],
  incident_date: '2026-12-01', incident_time: '08:15', location_type: 'physical', location_name: 'Guichet', location_address: '1 rue Fictive', location_url: 'https://exemple.test/lieu',
  location_note: 'Au fond du hall', city: 'Clichy', latitude: '0', longitude: '0', consequences_detail: 'Détail.', expectations: 'Attentes.', steps_taken: 'Démarches.', keywords: ['guichet'],
}
type Row = Record<string, unknown>
/** Everything stored about a case, except what a save always changes. */
function stored(id: number) {
  const dossier: Row = { ...(db.prepare('SELECT * FROM dossiers WHERE id=?').get(id) as Row), revision: null, updated_at: null }
  return { dossier, evidence: db.prepare('SELECT * FROM evidence WHERE dossier_id=? ORDER BY id').all(id), events: db.prepare('SELECT * FROM events WHERE dossier_id=? ORDER BY id').all(id) }
}
function submittedCase() {
  const { id } = createCase(alice, complete)
  const shared = addEvidence(alice, id, { name: 'publiable.txt', declaredType: 'text/plain', content: new TextEncoder().encode('publiable') })
  setEvidenceVisibility(alice, id, shared.id, 'public')
  addEvidence(alice, id, { name: 'privee.txt', declaredType: 'text/plain', content: new TextEncoder().encode('privée') })
  addLink(alice, id, { url: 'https://exemple.test/article', name: '' })
  addEvent(alice, id, { date: '2026-12-02', kind: 'demarche', description: 'Réclamation.' })
  submitCase(alice, id)
  return id
}
function publishedCase() { const id = submittedCase(); moderateCase(admin, id, 'approve', ''); return id }
/** Calls the action with exactly these form fields and returns where it redirects. */
async function save(id: number, fields: Record<string, string>) {
  const form = new FormData()
  form.set('id', String(id))
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  const error = await saveDossier(form).then(() => null, (e: unknown) => e as Error)
  return decodeURIComponent(error?.message ?? '')
}
const saved = (id: number) => `redirect:/mes-dossiers/${id}?enregistre=1`

describe('correction by a moderator', () => {
  beforeEach(async () => { jar.clear(); await createSession(admin.userId) })

  it.each([['submitted', submittedCase], ['published', publishedCase]])('keeps every field the form does not contain (%s case)', async (_status, create) => {
    const id = create(), before = stored(id)
    expect(before.dossier).toMatchObject({ category: 'Accessibilité', incident_date: '2026-12-01', latitude: 0, longitude: 0 })
    // Browsers send the line breaks of a text area as CRLF.
    expect(await save(id, { title: 'Titre corrigé', description: 'Récit initial.\r\nSecond paragraphe.', organisation: 'Organisme fictif', city: 'Clichy' })).toBe(saved(id))
    expect(stored(id)).toEqual({ ...before, dossier: { ...before.dossier, title: 'Titre corrigé' } })
  })

  it.each([['title', 'Titre seul'], ['description', 'Récit seul.']])('changes only the %s when it is the only field sent', async (name, value) => {
    const id = publishedCase(), before = stored(id)
    expect(await save(id, { [name]: value })).toBe(saved(id))
    expect(stored(id)).toEqual({ ...before, dossier: { ...before.dossier, [name]: value } })
  })

  it('erases a field sent empty, and nothing else', async () => {
    const id = publishedCase(), before = stored(id)
    expect(await save(id, { city: '' })).toBe(saved(id))
    expect(stored(id)).toEqual({ ...before, dossier: { ...before.dossier, city: '' } })
  })

  it('ignores fields the correction form does not offer', async () => {
    const id = publishedCase(), before = stored(id)
    await save(id, {
      title: 'Titre corrigé', category: 'Autre', incident_date: '2020-01-01', latitude: '10', longitude: '10', location_address: 'Ailleurs', keywords: 'intrus',
      status: 'draft', owner_id: String(bob.userId), moderation_note: 'intrus', published_at: '2020-01-01',
    })
    expect(stored(id)).toEqual({ ...before, dossier: { ...before.dossier, title: 'Titre corrigé' } })
  })

  it('refuses to correct a draft, which only its owner may edit', async () => {
    const { id } = createCase(alice, complete), before = stored(id)
    expect(await save(id, { title: 'intrus' })).toBe(`redirect:/mes-dossiers/${id}?erreur=Le dossier n’est pas modifiable dans son statut actuel.`)
    expect(stored(id)).toEqual(before)
  })
})

describe('correction without moderation rights', () => {
  it.each([
    ['the owner of a published case', alice, 'Le dossier n’est pas modifiable dans son statut actuel.'],
    ['another contributor', bob, 'Dossier introuvable.'],
  ])('refuses %s', async (_who, actor, message) => {
    const id = publishedCase(), before = stored(id)
    jar.clear(); await createSession(actor.userId)
    expect(await save(id, { title: 'intrus' })).toBe(`redirect:/mes-dossiers/${id}?erreur=${message}`)
    expect(stored(id)).toEqual(before)
  })

  it('sends an anonymous visitor to the sign-in page', async () => {
    const id = publishedCase(), before = stored(id)
    jar.clear()
    expect(await save(id, { title: 'intrus' })).toBe('redirect:/connexion')
    expect(stored(id)).toEqual(before)
  })
})
