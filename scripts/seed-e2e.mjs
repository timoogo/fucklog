import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
if (!process.env.FUCKLOG_DATA_DIR) throw new Error('Dossier de test requis')
const db = new DatabaseSync(join(process.env.FUCKLOG_DATA_DIR, 'fucklog.sqlite'))
db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE dossiers (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', organisation TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', incident_date TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', latitude REAL, longitude REAL, status TEXT NOT NULL DEFAULT 'draft', published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT INTO users (id,email,password) VALUES (1,'fixture@example.test','fixture');
INSERT INTO dossiers (id,owner_id,title,description,organisation,category,incident_date,city,latitude,longitude,status,published_at) VALUES (1,1,'Un remboursement promis, puis le grand silence','Exemple fictif de remboursement.','NovaTélécom','Services','2026-01-02','Lyon',45.76,4.84,'published','2026-11-12');`)
db.close()
