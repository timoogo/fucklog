'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import db, { passwordHash } from '@/lib/server/db'
import { createSession, currentUser, endSession, requireUser, verifyPassword } from '@/lib/server/auth'

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
function fail(path:string, message:string): never { redirect(`${path}?erreur=${encodeURIComponent(message)}`) }
function idOf(f:FormData) { const id=Number(str(f,'id')); if (!Number.isSafeInteger(id) || id<1) throw new Error('Identifiant invalide'); return id }
function owned(id:number, user:{id:number;role:string}) { const row=db.prepare('SELECT * FROM dossiers WHERE id=?').get(id) as {owner_id:number;status:string}|undefined; if(!row || (row.owner_id!==user.id && user.role!=='admin')) throw new Error('Accès refusé'); return row }
function refresh() { revalidatePath('/', 'layout') }
export async function register(f:FormData) {
 const email=str(f,'email').toLowerCase(), password=str(f,'password')
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || password.length<12 || password.length>256) fail('/inscription','Adresse invalide ou mot de passe de moins de 12 caractères.')
 try { db.prepare('INSERT INTO users (email,password) VALUES (?,?)').run(email,passwordHash(password)) } catch { fail('/inscription','Ce compte existe déjà.') }
 redirect('/connexion?inscription=1')
}
export async function login(f:FormData) {
 const email=str(f,'email').toLowerCase(), pass=str(f,'password')
 const user=db.prepare('SELECT id,password,active FROM users WHERE email=?').get(email) as {id:number;password:string;active:number}|undefined
 if(!user || !user.active || !verifyPassword(pass,user.password)) fail('/connexion','Identifiants incorrects.')
 await createSession(user.id); redirect('/mes-dossiers')
}
export async function logout() { await endSession(); redirect('/') }
export async function changePassword(f:FormData) { const u=await requireUser(); const row=db.prepare('SELECT password FROM users WHERE id=?').get(u.id) as {password:string}; const next=str(f,'newPassword'); if(!verifyPassword(str(f,'oldPassword'),row.password) || next.length<12 || next.length>256) fail('/compte','Mot de passe incorrect ou nouveau mot de passe trop court.'); db.prepare('UPDATE users SET password=? WHERE id=?').run(passwordHash(next),u.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); await endSession(); redirect('/connexion') }
export async function newDossier() { const u=await requireUser(); const result=db.prepare('INSERT INTO dossiers (owner_id) VALUES (?)').run(u.id); redirect(`/mes-dossiers/${result.lastInsertRowid}`) }
export async function saveDossier(f:FormData) {
 const u=await requireUser(), id=idOf(f), row=owned(id,u); if(row.status!=='draft' && row.status!=='rejected' && u.role!=='admin') throw new Error('Dossier non modifiable')
 const title=str(f,'title'), description=str(f,'description'), organisation=str(f,'organisation'), category=str(f,'category'), date=str(f,'incident_date'), city=str(f,'city'), lat=str(f,'latitude'), lon=str(f,'longitude')
 if(title.length>200 || description.length>20000 || organisation.length>200 || category.length>100 || city.length>120 || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) || (lat && (!Number.isFinite(Number(lat)) || Math.abs(Number(lat))>90)) || (lon && (!Number.isFinite(Number(lon)) || Math.abs(Number(lon))>180)) || (!!lat !== !!lon)) fail(`/mes-dossiers/${id}`,'Vérifiez les champs et les coordonnées.')
 db.prepare('UPDATE dossiers SET title=?,description=?,organisation=?,category=?,incident_date=?,city=?,latitude=?,longitude=? WHERE id=?').run(title,description,organisation,category,date,city,lat?Number(lat):null,lon?Number(lon):null,id); refresh(); redirect(`/mes-dossiers/${id}`)
}
export async function submitDossier(f:FormData) { const u=await requireUser(), id=idOf(f), row=owned(id,u); if(row.owner_id!==u.id || !['draft','rejected'].includes(row.status)) throw new Error('Transition interdite'); const result=db.prepare("UPDATE dossiers SET status='submitted' WHERE id=? AND title<>'' AND description<>'' AND organisation<>'' AND category<>'' AND incident_date<>''").run(id); if(!result.changes) fail(`/mes-dossiers/${id}`,'Complétez le titre, la description, l’organisme, la catégorie et la date.'); refresh(); redirect('/mes-dossiers') }
export async function addEvidence(f:FormData) { const u=await requireUser(), id=idOf(f), row=owned(id,u); if(row.owner_id!==u.id || !['draft','rejected'].includes(row.status)) throw new Error('Accès refusé'); const file=f.get('file'); if(!(file instanceof File) || !file.size || file.size>5*1024*1024 || !['image/png','image/jpeg','image/webp','application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.type)) fail(`/mes-dossiers/${id}`,'Fichier non accepté ou supérieur à 5 Mo.'); db.prepare('INSERT INTO evidence (dossier_id,name,mime,content) VALUES (?,?,?,?)').run(id,file.name.slice(0,200),file.type,Buffer.from(await file.arrayBuffer())); refresh(); redirect(`/mes-dossiers/${id}`) }
export async function deleteEvidence(f:FormData) { const u=await requireUser(), id=idOf(f), row=owned(id,u); if(row.owner_id!==u.id || !['draft','rejected'].includes(row.status)) throw new Error('Accès refusé'); db.prepare('DELETE FROM evidence WHERE id=? AND dossier_id=?').run(Number(str(f,'evidenceId')),id); refresh(); redirect(`/mes-dossiers/${id}`) }
export async function addEvent(f:FormData) { const u=await requireUser(), id=idOf(f), row=owned(id,u); if(row.owner_id!==u.id || !['draft','rejected'].includes(row.status)) throw new Error('Accès refusé'); const date=str(f,'date'), kind=str(f,'kind'), description=str(f,'description'); if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || !['fait','demarche','reponse'].includes(kind) || !description || description.length>5000) fail(`/mes-dossiers/${id}`,'Événement invalide.'); db.prepare('INSERT INTO events (dossier_id,date,kind,description) VALUES (?,?,?,?)').run(id,date,kind,description); refresh(); redirect(`/mes-dossiers/${id}`) }
export async function moderate(f:FormData) { await requireUser(true); const id=idOf(f), decision=str(f,'decision'); if(!['published','rejected'].includes(decision)) throw new Error('Décision invalide'); const r=db.prepare("UPDATE dossiers SET status=?,published_at=CASE WHEN ?='published' THEN date('now') ELSE NULL END WHERE id=? AND status='submitted'").run(decision,decision,id); if(!r.changes) throw new Error('Transition interdite'); refresh(); redirect('/admin') }
export async function addReference(f:FormData) { await requireUser(true); const type=str(f,'type'), name=str(f,'name'); if(!name || name.length>200 || !['organisations','categories'].includes(type)) throw new Error('Référence invalide'); db.prepare(type==='organisations'?'INSERT OR IGNORE INTO organisations VALUES (?)':'INSERT OR IGNORE INTO categories VALUES (?)').run(name); refresh(); redirect('/admin') }
export async function setUserStatus(f:FormData) { const user=await requireUser(true), id=idOf(f); if(id===user.id) throw new Error('Impossible de désactiver son compte'); db.prepare('UPDATE users SET active=CASE active WHEN 1 THEN 0 ELSE 1 END WHERE id=?').run(id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); refresh(); redirect('/admin') }
export async function sessionUser() { return currentUser() }
export async function setUserRole(f:FormData) { const user=await requireUser(true), id=idOf(f); if(id===user.id) throw new Error('Impossible de modifier son propre rôle'); db.prepare("UPDATE users SET role=CASE role WHEN 'admin' THEN 'user' ELSE 'admin' END WHERE id=?").run(id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); refresh(); redirect('/admin') }
export async function deleteReference(f:FormData) { await requireUser(true); const type=str(f,'type'), name=str(f,'name'); if(!['organisations','categories'].includes(type)) throw new Error('Référence invalide'); db.prepare(type==='organisations'?'DELETE FROM organisations WHERE name=?':'DELETE FROM categories WHERE name=?').run(name); refresh(); redirect('/admin') }
