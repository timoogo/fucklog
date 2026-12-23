import 'server-only'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, scryptSync } from 'node:crypto'
import { dossiers as demoDossiers } from '@/lib/demo-data'

/** Creates the base tables of a new database (idempotent). */
function createSchema(db: DatabaseSync) {
  db.exec(`PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dossiers (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', organisation TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', incident_date TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', latitude REAL, longitude REAL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','published','rejected')), published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS evidence (id INTEGER PRIMARY KEY, dossier_id INTEGER NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, dossier_id INTEGER NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE, date TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS organisations (name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS categories (name TEXT PRIMARY KEY);
`)
}
export function passwordHash(password: string) { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password, salt, 64).toString('hex')}` }

// Comptes de test locaux (voir README). Jamais de compte réel.
function createLocalAccounts(db: DatabaseSync) {
  for (const [email, password, role] of [['admin@fucklog.local', 'FuckLog-local-2026!', 'admin'], ['test@fucklog.local', 'FuckLog-test-2026!', 'user']] as const) {
    if (!db.prepare('SELECT id FROM users WHERE email = ?').get(email)) db.prepare('INSERT OR IGNORE INTO users (email,password,role) VALUES (?,?,?)').run(email, passwordHash(password), role)
  }
}

const daysBefore = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10)

/** Consequences offered by default; administrators manage the list afterwards. */
const defaultConsequences = ['Perte financière', 'Perte de temps', 'Privation d’un service', 'Stress ou anxiété', 'Atteinte à la santé', 'Atteinte aux données personnelles']

/**
 * v3 — declaration in steps. Rebuilds three tables (SQLite cannot alter a CHECK constraint or a column's nullability):
 * organisations get an id, aliases, X handle and a review status; dossiers get the extended declaration and a `private` status;
 * evidence gets links, per-item visibility and anonymised versions. Existing rows are copied unchanged, evidence stays private.
 */
function migrateDeclaration(db: DatabaseSync) {
  db.exec(`CREATE TABLE organisations_v3 (id INTEGER PRIMARY KEY, name TEXT NOT NULL, aliases TEXT NOT NULL DEFAULT '[]', x_handle TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'provisional' CHECK(status IN ('validated','provisional','rejected')), created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT INTO organisations_v3 (name,status) SELECT name,'validated' FROM organisations ORDER BY name;
INSERT INTO organisations_v3 (name,status) SELECT DISTINCT organisation,'provisional' FROM dossiers WHERE organisation<>'' AND organisation NOT IN (SELECT name FROM organisations) ORDER BY organisation;
DROP TABLE organisations;
ALTER TABLE organisations_v3 RENAME TO organisations;
CREATE TABLE IF NOT EXISTS consequences (name TEXT PRIMARY KEY);
CREATE TABLE dossiers_v3 (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  organisation TEXT NOT NULL DEFAULT '', organisation_id INTEGER REFERENCES organisations(id) ON DELETE SET NULL, category TEXT NOT NULL DEFAULT '', consequences TEXT NOT NULL DEFAULT '[]',
  incident_date TEXT NOT NULL DEFAULT '', incident_time TEXT NOT NULL DEFAULT '',
  location_type TEXT NOT NULL DEFAULT '' CHECK(location_type IN ('','physical','digital','other')), location_name TEXT NOT NULL DEFAULT '', location_address TEXT NOT NULL DEFAULT '',
  location_url TEXT NOT NULL DEFAULT '', location_note TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', latitude REAL, longitude REAL,
  consequences_detail TEXT NOT NULL DEFAULT '', expectations TEXT NOT NULL DEFAULT '', steps_taken TEXT NOT NULL DEFAULT '', keywords TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','private','submitted','published','rejected')), moderation_note TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0, published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT INTO dossiers_v3 (id,owner_id,title,description,organisation,organisation_id,category,incident_date,location_type,city,latitude,longitude,status,moderation_note,published_at,created_at,updated_at)
  SELECT d.id,d.owner_id,d.title,d.description,d.organisation,(SELECT o.id FROM organisations o WHERE o.name=d.organisation),d.category,d.incident_date,
    CASE WHEN d.city<>'' THEN 'physical' ELSE '' END,d.city,d.latitude,d.longitude,d.status,d.moderation_note,d.published_at,d.created_at,d.created_at FROM dossiers d;
DROP TABLE dossiers;
ALTER TABLE dossiers_v3 RENAME TO dossiers;
CREATE INDEX dossiers_owner ON dossiers (owner_id);
CREATE INDEX dossiers_organisation ON dossiers (organisation_id);
CREATE TABLE evidence_v3 (id INTEGER PRIMARY KEY, dossier_id INTEGER NOT NULL REFERENCES dossiers(id) ON DELETE CASCADE, kind TEXT NOT NULL DEFAULT 'file' CHECK(kind IN ('file','link')),
  name TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '', content BLOB, url TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','public')),
  original_id INTEGER REFERENCES evidence(id) ON DELETE CASCADE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((kind='file' AND content IS NOT NULL) OR (kind='link' AND url<>'')));
INSERT INTO evidence_v3 (id,dossier_id,name,mime,content) SELECT id,dossier_id,name,mime,content FROM evidence;
DROP TABLE evidence;
ALTER TABLE evidence_v3 RENAME TO evidence;
CREATE INDEX evidence_dossier ON evidence (dossier_id);
CREATE UNIQUE INDEX evidence_one_version ON evidence (original_id) WHERE original_id IS NOT NULL;`)
  for (const name of defaultConsequences) db.prepare('INSERT OR IGNORE INTO consequences (name) VALUES (?)').run(name)
  const violations = db.prepare('PRAGMA foreign_key_check').all()
  if (violations.length) throw new Error(`Migration v3 : ${violations.length} référence(s) invalide(s)`)
}

/**
 * Migrations versionnées par PRAGMA user_version. BEGIN IMMEDIATE sérialise les processus du build.
 * Foreign keys are off during migrations (a PRAGMA has no effect inside a transaction): dropping a rebuilt table
 * must not cascade to its children. Each rebuild checks the references itself before committing.
 */
function migrate(db: DatabaseSync) {
  db.exec('PRAGMA foreign_keys=OFF')
  db.exec('BEGIN IMMEDIATE')
  try {
    const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
    if (version < 1) {
      const columns = db.prepare('PRAGMA table_info(dossiers)').all() as { name: string }[]
      if (!columns.some(c => c.name === 'moderation_note')) db.exec("ALTER TABLE dossiers ADD COLUMN moderation_note TEXT NOT NULL DEFAULT ''")
      // Base neuve : on publie les exemples fictifs pour que l'observatoire ne soit pas vide.
      const { count } = db.prepare('SELECT COUNT(*) AS count FROM dossiers').get() as { count: number }
      const owner = db.prepare('SELECT id FROM users WHERE email = ?').get('test@fucklog.local') as { id: number } | undefined
      if (count === 0 && owner) for (const d of demoDossiers) {
        const { lastInsertRowid } = db.prepare("INSERT INTO dossiers (owner_id,title,description,organisation,category,incident_date,city,latitude,longitude,status,published_at) VALUES (?,?,?,?,?,?,?,?,?,'published',?)")
          .run(owner.id, d.title, d.narrative.join('\n\n'), d.organisation, d.category, daysBefore(d.publicationDate, 90), d.geography.city ?? '', d.geography.latitude, d.geography.longitude, d.publicationDate)
        db.prepare("INSERT INTO events (dossier_id,date,kind,description) VALUES (?,?,'demarche','Réclamation fictive adressée au service client.')").run(lastInsertRowid, daysBefore(d.publicationDate, 60))
        if (d.status !== 'Sans réponse') db.prepare("INSERT INTO events (dossier_id,date,kind,description) VALUES (?,?,'reponse','Réponse fictive de l’organisme.')").run(lastInsertRowid, daysBefore(d.publicationDate, 20))
        db.prepare('INSERT OR IGNORE INTO organisations (name) VALUES (?)').run(d.organisation)
        db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run(d.category)
      }
      // Offered once, when the database is created: administrators may remove it afterwards.
      db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run('Service public')
      db.exec('PRAGMA user_version = 1')
    }
    if (version < 2) {
      // Agent Gateway (additive). Keys are stored hashed; the request log never stores bodies or secrets.
      db.exec(`CREATE TABLE IF NOT EXISTS agent_settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS api_keys (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, key_prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, permissions TEXT NOT NULL, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at INTEGER NOT NULL, expires_at INTEGER, revoked_at INTEGER, last_used_at INTEGER);
CREATE TABLE IF NOT EXISTS api_request_log (id INTEGER PRIMARY KEY, api_key_id INTEGER REFERENCES api_keys(id) ON DELETE SET NULL, channel TEXT NOT NULL, operation TEXT NOT NULL, status INTEGER NOT NULL, error_code TEXT, duration_ms INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS api_request_log_key_time ON api_request_log (api_key_id, created_at);
CREATE INDEX IF NOT EXISTS api_request_log_time ON api_request_log (created_at);
CREATE TABLE IF NOT EXISTS idempotency_records (api_key_id INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE, idempotency_key TEXT NOT NULL, operation TEXT NOT NULL, request_hash TEXT NOT NULL, response_status INTEGER, response_body TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (api_key_id, idempotency_key));`)
      db.exec('PRAGMA user_version = 2')
    }
    if (version < 3) {
      migrateDeclaration(db)
      db.exec('PRAGMA user_version = 3')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally {
    db.exec('PRAGMA foreign_keys=ON')
  }
}
let connection: DatabaseSync | undefined

/**
 * Opens the database on first use, never when the module is imported. `next build` imports every route: opening
 * there would create, migrate or seed the developer's `.local-data/` database. During the build any access fails
 * instead, which also catches a page that would bake private data into static HTML.
 */
function open(): DatabaseSync {
  if (connection) return connection
  if (process.env.NEXT_PHASE === 'phase-production-build') throw new Error('Database access during `next build` is not allowed: render this route dynamically.')
  const dir = process.env.FUCKLOG_DATA_DIR || join(process.cwd(), '.local-data')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'fucklog.sqlite'))
  createSchema(db)
  createLocalAccounts(db)
  migrate(db)
  connection = db
  return db
}

/** The database, opened lazily (see `open`). Same API as `DatabaseSync`. */
const db = new Proxy({} as DatabaseSync, {
  get(_target, property) {
    const target = open()
    const value: unknown = Reflect.get(target, property, target)
    return typeof value === 'function' ? value.bind(target) : value
  },
})

/** Runs `run` in a write transaction; any error rolls it back. */
export function transaction<T>(run: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export default db
