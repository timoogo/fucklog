// @vitest-environment node
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { beforeAll, describe, expect, it, vi } from 'vitest'

/** A database as written by the version before the declaration in steps (schema v2). */
function legacyDatabase(dir: string) {
  const legacy = new DatabaseSync(join(dir, 'fucklog.sqlite'))
  legacy.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE dossiers (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', organisation TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', incident_date TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', latitude REAL, longitude REAL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','published','rejected')), published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, moderation_note TEXT NOT NULL DEFAULT '');
CREATE TABLE evidence (id INTEGER PRIMARY KEY, dossier_id INTEGER NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL);
CREATE TABLE events (id INTEGER PRIMARY KEY, dossier_id INTEGER NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE, date TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL);
CREATE TABLE organisations (name TEXT PRIMARY KEY);
CREATE TABLE categories (name TEXT PRIMARY KEY);
INSERT INTO users (id,email,password) VALUES (1,'legacy@example.test','x');
INSERT INTO organisations VALUES ('NovaTélécom');
INSERT INTO dossiers (id,owner_id,title,organisation,city,latitude,longitude,status,published_at) VALUES (1,1,'Publié','NovaTélécom','Lyon',45.76,4.84,'published','2026-11-12');
INSERT INTO dossiers (id,owner_id,title,organisation,status) VALUES (2,1,'Brouillon','Organisme saisi librement','draft');
INSERT INTO evidence (dossier_id,name,mime,content) VALUES (1,'piece.txt','text/plain',x'6869');
INSERT INTO events (dossier_id,date,kind,description) VALUES (1,'2026-10-01','demarche','Réclamation.');
PRAGMA user_version = 2;`)
  legacy.close()
}

let db: DatabaseSync
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fucklog-migration-'))
  legacyDatabase(dir)
  process.env.FUCKLOG_DATA_DIR = dir
  db = (await import('@/lib/server/db')).default
})

describe('migration v3', () => {
  it('keeps every dossier, its evidence and its timeline', () => {
    expect(db.prepare('SELECT id,title,status FROM dossiers ORDER BY id').all()).toEqual([{ id: 1, title: 'Publié', status: 'published' }, { id: 2, title: 'Brouillon', status: 'draft' }])
    expect(db.prepare('SELECT name,kind,visibility,content FROM evidence').get()).toMatchObject({ name: 'piece.txt', kind: 'file', visibility: 'private' })
    expect(db.prepare('SELECT COUNT(*) AS n FROM events').get()).toEqual({ n: 1 })
  })

  it('links dossiers to organisations: catalogue entries are validated, free-text ones provisional', () => {
    const rows = db.prepare('SELECT d.id, o.name, o.status FROM dossiers d JOIN organisations o ON o.id=d.organisation_id ORDER BY d.id').all()
    expect(rows).toEqual([{ id: 1, name: 'NovaTélécom', status: 'validated' }, { id: 2, name: 'Organisme saisi librement', status: 'provisional' }])
  })

  it('types existing locations as physical only when a city is known', () => {
    expect(db.prepare('SELECT id, location_type FROM dossiers ORDER BY id').all()).toEqual([{ id: 1, location_type: 'physical' }, { id: 2, location_type: '' }])
  })

  it('accepts the private status and seeds administrable consequences', () => {
    db.prepare("UPDATE dossiers SET status='private' WHERE id=2").run()
    expect((db.prepare('SELECT COUNT(*) AS n FROM consequences').get() as { n: number }).n).toBeGreaterThan(0)
  })

  it('leaves foreign keys enforced after migrating', () => {
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })
    expect(() => db.prepare('INSERT INTO evidence (dossier_id,name,mime,content) VALUES (999,?,?,?)').run('x', 'text/plain', new Uint8Array([1]))).toThrow()
  })
})

describe('category offered by default', () => {
  const offered = (database: DatabaseSync) => database.prepare("SELECT COUNT(*) AS n FROM categories WHERE name='Service public'").get()
  const restart = async () => { vi.resetModules(); return (await import('@/lib/server/db')).default }

  it('is offered by a new database, and stays removed after a restart', async () => {
    process.env.FUCKLOG_DATA_DIR = mkdtempSync(join(tmpdir(), 'fucklog-category-'))
    const first = await restart()
    expect(offered(first)).toEqual({ n: 1 })
    first.prepare("DELETE FROM categories WHERE name='Service public'").run()
    expect(offered(await restart())).toEqual({ n: 0 })
  })
})
