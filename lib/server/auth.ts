import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import db from './db'

export type User = { id: number; email: string; role: 'user' | 'admin'; active: number }
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export function verifyPassword(password: string, hash: string) {
 const [salt, value] = hash.split(':'); if (!salt || !value) return false
 const expected = Buffer.from(value, 'hex'); const actual = scryptSync(password, salt, 64)
 return expected.length === actual.length && timingSafeEqual(expected, actual)
}
export async function currentUser(): Promise<User | null> {
 const token = (await cookies()).get('fucklog_session')?.value
 if (!token) return null
 return (db.prepare('SELECT users.id, users.email, users.role, users.active FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token=? AND sessions.expires>? AND users.active=1').get(digest(token), Date.now()) as User | undefined) ?? null
}
export async function requireUser(admin = false) { const user = await currentUser(); if (!user) redirect('/connexion'); if (admin && user.role !== 'admin') redirect('/mes-dossiers'); return user }
export async function createSession(id: number) {
 const token = randomBytes(32).toString('hex'); const expires = Date.now()+7*86400000
 db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now())
 db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), id, expires)
 ;(await cookies()).set('fucklog_session', token, { httpOnly:true, sameSite:'lax', secure:process.env.NODE_ENV === 'production', path:'/', expires:new Date(expires) })
}
export async function endSession() { const jar=await cookies(); const token=jar.get('fucklog_session')?.value; if(token) db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token)); jar.delete('fucklog_session') }
