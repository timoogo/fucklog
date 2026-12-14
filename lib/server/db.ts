import 'server-only'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, scryptSync } from 'node:crypto'

const dir = process.env.FUCKLOG_DATA_DIR || join(process.cwd(), '.local-data')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const db = new DatabaseSync(join(dir, 'fucklog.sqlite'))
db.exec(`PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dossiers (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', organisation TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', incident_date TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', latitude REAL, longitude REAL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','published','rejected')), published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS evidence (id INTEGER PRIMARY KEY, dossier_id INTEGER NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, dossier_id INTEGER NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE, date TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS organisations (name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS categories (name TEXT PRIMARY KEY);
`)
export function passwordHash(password: string) { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password, salt, 64).toString('hex')}` }
const seed = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@fucklog.local')
if (!seed) db.prepare('INSERT OR IGNORE INTO users (email,password,role) VALUES (?,?,?)').run('admin@fucklog.local', passwordHash('FuckLog-local-2026!'), 'admin')
const contributor = db.prepare('SELECT id FROM users WHERE email = ?').get('test@fucklog.local')
if (!contributor) db.prepare('INSERT OR IGNORE INTO users (email,password,role) VALUES (?,?,?)').run('test@fucklog.local', passwordHash('FuckLog-test-2026!'), 'user')
db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run('Service public')
export default db
