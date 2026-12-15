'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import db, { passwordHash } from '@/lib/server/db'
import { createSession, endSession, requireUser, verifyPassword, type User } from '@/lib/server/auth'
import { missingForSubmission } from '@/lib/dossiers'
import { addEvent as addCaseEvent, addEvidence as addCaseEvidence, CaseServiceError, createCase, getCase, moderateCase, removeEvent, removeEvidence, submitCase, updateCase, type Actor } from '@/lib/server/cases'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const fields = (f: FormData, keys: string[]) => Object.fromEntries(keys.map(k => [k, str(f, k)]))
function fail(path: string, message: string): never { redirect(`${path}?erreur=${encodeURIComponent(message)}`) }
function positiveId(value: string) { const id = Number(value); if (!Number.isSafeInteger(id) || id < 1) throw new Error('Identifiant invalide'); return id }
function refresh() { revalidatePath('/', 'layout') }

// --- Comptes ---------------------------------------------------------------

export async function register(f: FormData) {
  const email = str(f, 'email').toLowerCase(), password = String(f.get('password') ?? '')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 256) fail('/inscription', 'Adresse invalide ou mot de passe de moins de 12 caractères.')
  try { db.prepare('INSERT INTO users (email,password) VALUES (?,?)').run(email, passwordHash(password)) } catch { fail('/inscription', 'Ce compte existe déjà.') }
  redirect('/connexion?inscription=1')
}

export async function login(f: FormData) {
  const email = str(f, 'email').toLowerCase(), password = String(f.get('password') ?? '')
  const user = db.prepare('SELECT id,password,active,role FROM users WHERE email=?').get(email) as { id: number; password: string; active: number; role: string } | undefined
  if (!user || !user.active || !verifyPassword(password, user.password)) fail('/connexion', 'Identifiants incorrects.')
  await createSession(user.id)
  redirect(user.role === 'admin' ? '/admin' : '/mes-dossiers')
}

export async function logout() { await endSession(); redirect('/') }

export async function changePassword(f: FormData) {
  const user = await requireUser()
  const row = db.prepare('SELECT password FROM users WHERE id=?').get(user.id) as { password: string }
  const next = String(f.get('newPassword') ?? '')
  if (!verifyPassword(String(f.get('oldPassword') ?? ''), row.password) || next.length < 12 || next.length > 256) fail('/compte', 'Mot de passe actuel incorrect ou nouveau mot de passe trop court.')
  db.prepare('UPDATE users SET password=? WHERE id=?').run(passwordHash(next), user.id)
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id)
  await endSession()
  redirect('/connexion?motdepasse=1')
}

// --- Dossiers (via the shared case service) ---------------------------------

const actorOf = (user: User): Actor => ({ userId: user.id, isAdmin: user.role === 'admin' })
const caseIdOf = (f: FormData) => positiveId(str(f, 'id'))
/** Runs a case operation and turns business errors into a message on the case page. */
async function onCase(f: FormData, run: (actor: Actor, caseId: number) => void, success = '') {
  const user = await requireUser(), caseId = caseIdOf(f)
  try {
    run(actorOf(user), caseId)
  } catch (error) {
    if (error instanceof CaseServiceError) fail(`/mes-dossiers/${caseId}`, error.code === 'INCOMPLETE_CASE' && error.details.length ? `Avant de soumettre, complétez et enregistrez : ${missingForSubmission(getCase(actorOf(user), caseId)).join(', ')}.` : error.message)
    throw error
  }
  refresh()
  redirect(`/mes-dossiers/${caseId}${success}`)
}
const caseFields = (f: FormData) => fields(f, ['title', 'description', 'organisation', 'category', 'incident_date', 'city', 'latitude', 'longitude'])

export async function newDossier() {
  const user = await requireUser()
  const created = createCase(actorOf(user), {})
  redirect(`/mes-dossiers/${created.id}`)
}

export async function saveDossier(f: FormData) { await onCase(f, (actor, id) => updateCase(actor, id, caseFields(f)), '?enregistre=1') }
export async function submitDossier(f: FormData) { await onCase(f, (actor, id) => submitCase(actor, id), '?soumis=1') }

export async function addEvidence(f: FormData) {
  const file = f.get('file')
  const upload = file instanceof File ? { name: file.name, declaredType: file.type, content: new Uint8Array(await file.arrayBuffer()) } : null
  await onCase(f, (actor, id) => {
    if (!upload) throw new CaseServiceError('VALIDATION_ERROR', 'Choisissez un fichier de 5 Mo maximum.')
    addCaseEvidence(actor, id, upload)
  })
}
export async function deleteEvidence(f: FormData) { await onCase(f, (actor, id) => removeEvidence(actor, id, positiveId(str(f, 'evidenceId')))) }
export async function addEvent(f: FormData) { await onCase(f, (actor, id) => addCaseEvent(actor, id, { date: str(f, 'date'), kind: str(f, 'kind'), description: str(f, 'description') })) }
export async function deleteEvent(f: FormData) { await onCase(f, (actor, id) => removeEvent(actor, id, positiveId(str(f, 'eventId')))) }

// --- Administration --------------------------------------------------------

export async function moderate(f: FormData) {
  const admin = await requireUser(true), caseId = caseIdOf(f)
  try {
    moderateCase(actorOf(admin), caseId, str(f, 'decision'), str(f, 'note'))
  } catch (error) {
    if (error instanceof CaseServiceError) fail(`/mes-dossiers/${caseId}`, error.message)
    throw error
  }
  refresh()
  redirect('/admin?decision=1')
}

const referenceTable = (type: string) => { if (type !== 'categories' && type !== 'consequences') throw new Error('Référence invalide'); return type }
export async function addReference(f: FormData) {
  await requireUser(true)
  const table = referenceTable(str(f, 'type')), name = str(f, 'name').replace(/\s+/g, ' ')
  if (!name || name.length > 100) fail('/admin', 'Nom invalide (100 caractères maximum).')
  db.prepare(`INSERT OR IGNORE INTO ${table} (name) VALUES (?)`).run(name)
  refresh()
  redirect('/admin#referentiels')
}
export async function deleteReference(f: FormData) {
  await requireUser(true)
  db.prepare(`DELETE FROM ${referenceTable(str(f, 'type'))} WHERE name=?`).run(str(f, 'name'))
  refresh()
  redirect('/admin#referentiels')
}

export async function setUserStatus(f: FormData) {
  const admin = await requireUser(true), id = positiveId(str(f, 'id'))
  if (id === admin.id) throw new Error('Impossible de désactiver son propre compte')
  db.prepare('UPDATE users SET active=CASE active WHEN 1 THEN 0 ELSE 1 END WHERE id=?').run(id)
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(id)
  refresh()
  redirect('/admin#utilisateurs')
}
export async function setUserRole(f: FormData) {
  const admin = await requireUser(true), id = positiveId(str(f, 'id'))
  if (id === admin.id) throw new Error('Impossible de modifier son propre rôle')
  db.prepare("UPDATE users SET role=CASE role WHEN 'admin' THEN 'user' ELSE 'admin' END WHERE id=?").run(id)
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(id)
  refresh()
  redirect('/admin#utilisateurs')
}
