// @vitest-environment node
import '@/test/server-env'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import db, { passwordHash } from '@/lib/server/db'
import { createCase, listEvidence, type Actor } from '@/lib/server/cases'
import type { User } from '@/lib/server/auth'
import { POST } from './route'

const session = vi.hoisted(() => ({ user: null as User | null }))
vi.mock('@/lib/server/auth', () => ({ currentUser: async () => session.user }))

function newUser(email: string): Actor & { user: User } {
  const { lastInsertRowid } = db.prepare('INSERT INTO users (email,password,role) VALUES (?,?,?)').run(email, passwordHash('password-test-local'), 'user')
  const id = Number(lastInsertRowid)
  return { userId: id, isAdmin: false, user: { id, email, role: 'user' } as User }
}
const owner = newUser('owner@example.test'), other = newUser('other@example.test')
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

function upload(caseId: number, { origin = 'http://127.0.0.1:3000', content = png, name = 'capture.png', type = 'image/png' }: { origin?: string | null; content?: Uint8Array; name?: string; type?: string } = {}) {
  const form = new FormData()
  form.append('file', new File([content], name, { type }))
  const headers = new Headers({ host: '127.0.0.1:3000' })
  if (origin) headers.set('origin', origin)
  return POST(new Request(`http://127.0.0.1:3000/api/dossiers/${caseId}/preuves`, { method: 'POST', body: form, headers }), { params: Promise.resolve({ id: String(caseId) }) })
}

describe('evidence upload route', () => {
  let caseId: number
  beforeEach(() => { session.user = owner.user; caseId = createCase(owner, { title: 'Dossier' }).id })

  it('stores the owner’s file as private', async () => {
    const response = await upload(caseId)
    expect(response.status).toBe(201)
    expect((await response.json()).evidence).toMatchObject({ name: 'capture.png', mime: 'image/png', visibility: 'private' })
    expect(listEvidence(owner, caseId)).toHaveLength(1)
  })

  it('refuses requests without this site’s Origin, so another site cannot post with the session cookie', async () => {
    expect((await upload(caseId, { origin: null })).status).toBe(403)
    expect((await upload(caseId, { origin: 'https://evil.example' })).status).toBe(403)
    expect(listEvidence(owner, caseId)).toHaveLength(0)
  })

  it('requires a session and hides other people’s dossiers', async () => {
    session.user = null
    expect((await upload(caseId)).status).toBe(401)
    session.user = other.user
    expect((await upload(caseId)).status).toBe(404)
    expect(listEvidence(owner, caseId)).toHaveLength(0)
  })

  it('rejects a file whose content does not match its type', async () => {
    const response = await upload(caseId, { content: new TextEncoder().encode('not an image'), name: 'faux.png' })
    expect(response.status).toBe(422)
  })
})
