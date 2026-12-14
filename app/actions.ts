'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import db, { passwordHash } from '@/lib/server/db'
import { createSession, endSession, requireUser, verifyPassword, type User } from '@/lib/server/auth'
import { adminCanEdit, detectEvidenceType, maxEvidenceBytes, missingForSubmission, moderationTarget, ownerCanEdit, parseDossierInput, parseEventInput } from '@/lib/dossiers'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const fields = (f: FormData, keys: string[]) => Object.fromEntries(keys.map(k => [k, str(f, k)]))
function fail(path: string, message: string): never { redirect(`${path}?erreur=${encodeURIComponent(message)}`) }
function positiveId(value: string) { const id = Number(value); if (!Number.isSafeInteger(id) || id < 1) throw new Error('Identifiant invalide'); return id }
function refresh() { revalidatePath('/', 'layout') }

type DossierRow = { id: number; owner_id: number; status: string; title: string; description: string; organisation: string; category: string; incident_date: string }
function dossierOf(f: FormData) {
  const row = db.prepare('SELECT id,owner_id,status,title,description,organisation,category,incident_date FROM dossiers WHERE id=?').get(positiveId(str(f, 'id'))) as DossierRow | undefined
  if (!row) throw new Error('Dossier introuvable')
  return row
}
/** Le propriétaire complète son dossier tant qu'il est en brouillon ou refusé. */
async function ownDraft(f: FormData) {
  const user = await requireUser(), row = dossierOf(f)
  if (row.owner_id !== user.id || !ownerCanEdit(row.status)) throw new Error('Accès refusé')
  return row
}
const canEdit = (user: User, row: DossierRow) => (row.owner_id === user.id && ownerCanEdit(row.status)) || (user.role === 'admin' && adminCanEdit(row.status))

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

// --- Dossiers --------------------------------------------------------------

export async function newDossier() {
  const user = await requireUser()
  const { lastInsertRowid } = db.prepare('INSERT INTO dossiers (owner_id) VALUES (?)').run(user.id)
  redirect(`/mes-dossiers/${lastInsertRowid}`)
}

export async function saveDossier(f: FormData) {
  const user = await requireUser(), row = dossierOf(f)
  if (!canEdit(user, row)) throw new Error('Dossier non modifiable')
  const input = parseDossierInput(fields(f, ['title', 'description', 'organisation', 'category', 'incident_date', 'city', 'latitude', 'longitude']))
  if (!input.ok) fail(`/mes-dossiers/${row.id}`, input.error)
  const d = input.value
  db.prepare('UPDATE dossiers SET title=?,description=?,organisation=?,category=?,incident_date=?,city=?,latitude=?,longitude=? WHERE id=?').run(d.title, d.description, d.organisation, d.category, d.incident_date, d.city, d.latitude, d.longitude, row.id)
  refresh()
  redirect(`/mes-dossiers/${row.id}?enregistre=1`)
}

export async function submitDossier(f: FormData) {
  const row = await ownDraft(f)
  const missing = missingForSubmission(row)
  if (missing.length) fail(`/mes-dossiers/${row.id}`, `Avant de soumettre, complétez et enregistrez : ${missing.join(', ')}.`)
  db.prepare("UPDATE dossiers SET status='submitted', moderation_note='' WHERE id=?").run(row.id)
  refresh()
  redirect(`/mes-dossiers/${row.id}?soumis=1`)
}

export async function addEvidence(f: FormData) {
  const row = await ownDraft(f), file = f.get('file')
  if (!(file instanceof File) || !file.size || file.size > maxEvidenceBytes) fail(`/mes-dossiers/${row.id}`, 'Choisissez un fichier de 5 Mo maximum.')
  const content = new Uint8Array(await file.arrayBuffer())
  const mime = detectEvidenceType(content, file.type)
  if (!mime) fail(`/mes-dossiers/${row.id}`, 'Fichier refusé : formats acceptés PNG, JPEG, WebP, PDF, texte et Word (.docx), et le contenu doit correspondre au format.')
  db.prepare('INSERT INTO evidence (dossier_id,name,mime,content) VALUES (?,?,?,?)').run(row.id, file.name.slice(0, 200) || 'piece', mime, content)
  refresh()
  redirect(`/mes-dossiers/${row.id}`)
}

export async function deleteEvidence(f: FormData) {
  const row = await ownDraft(f)
  db.prepare('DELETE FROM evidence WHERE id=? AND dossier_id=?').run(positiveId(str(f, 'evidenceId')), row.id)
  refresh()
  redirect(`/mes-dossiers/${row.id}`)
}

export async function addEvent(f: FormData) {
  const row = await ownDraft(f)
  const event = parseEventInput(fields(f, ['date', 'kind', 'description']))
  if (!event.ok) fail(`/mes-dossiers/${row.id}`, event.error)
  db.prepare('INSERT INTO events (dossier_id,date,kind,description) VALUES (?,?,?,?)').run(row.id, event.value.date, event.value.kind, event.value.description)
  refresh()
  redirect(`/mes-dossiers/${row.id}`)
}

export async function deleteEvent(f: FormData) {
  const row = await ownDraft(f)
  db.prepare('DELETE FROM events WHERE id=? AND dossier_id=?').run(positiveId(str(f, 'eventId')), row.id)
  refresh()
  redirect(`/mes-dossiers/${row.id}`)
}

// --- Administration --------------------------------------------------------

export async function moderate(f: FormData) {
  await requireUser(true)
  const row = dossierOf(f), decision = str(f, 'decision'), note = str(f, 'note').slice(0, 2000)
  const target = moderationTarget(row.status, decision)
  if (!target) throw new Error('Transition interdite')
  if (target === 'rejected' && !note) fail(`/mes-dossiers/${row.id}`, 'Indiquez le motif du refus : il sera transmis au contributeur.')
  if (target === 'published' && missingForSubmission(row).length) fail(`/mes-dossiers/${row.id}`, 'Ce dossier est incomplet et ne peut pas être publié.')
  db.prepare("UPDATE dossiers SET status=?, moderation_note=?, published_at=CASE WHEN ?='published' THEN date('now') ELSE NULL END WHERE id=? AND status=?").run(target, note, target, row.id, row.status)
  refresh()
  redirect('/admin?decision=1')
}

const referenceTable = (type: string) => { if (type !== 'organisations' && type !== 'categories') throw new Error('Référence invalide'); return type }
export async function addReference(f: FormData) {
  await requireUser(true)
  const table = referenceTable(str(f, 'type')), name = str(f, 'name')
  if (!name || name.length > 200) fail('/admin', 'Nom invalide (200 caractères maximum).')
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
