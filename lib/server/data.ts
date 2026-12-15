import 'server-only'
import db from './db'
import { toPublicDossier, type PublicEvent, type PublishedRow } from '@/lib/dossiers'
import type { Dossier, PublicEvidence } from '@/lib/demo-data'

/** Seule source de l'observatoire public : dossiers publiés, projetés sans données privées. */
export function publicDossiers(): Dossier[] {
  const rows = db.prepare("SELECT id,title,description,organisation,category,incident_date,city,latitude,longitude,published_at,location_type,location_name,location_url,keywords,consequences FROM dossiers WHERE status='published' ORDER BY published_at DESC, id DESC").all() as unknown as PublishedRow[]
  const events = db.prepare("SELECT events.dossier_id, events.date, events.kind FROM events JOIN dossiers ON dossiers.id=events.dossier_id WHERE dossiers.status='published'").all() as unknown as (PublicEvent & { dossier_id: number })[]
  const evidence = db.prepare("SELECT evidence.dossier_id, COUNT(*) AS count FROM evidence JOIN dossiers ON dossiers.id=evidence.dossier_id WHERE dossiers.status='published' GROUP BY evidence.dossier_id").all() as unknown as { dossier_id: number; count: number }[]
  // Only items their owner explicitly made public; an original with an anonymised version can never be public (see setEvidenceVisibility).
  const shared = db.prepare("SELECT evidence.dossier_id, evidence.id, evidence.kind, evidence.name, evidence.mime, evidence.url FROM evidence JOIN dossiers ON dossiers.id=evidence.dossier_id WHERE dossiers.status='published' AND evidence.visibility='public' ORDER BY evidence.id").all() as unknown as (PublicEvidence & { dossier_id: number })[]
  const publicItems = (id: number): PublicEvidence[] => shared.filter(e => e.dossier_id === id).map(e => ({ id: e.id, kind: e.kind, name: e.name, mime: e.mime, url: e.url }))
  return rows.map(row => toPublicDossier(row, events.filter(e => e.dossier_id === row.id), evidence.find(e => e.dossier_id === row.id)?.count ?? 0, publicItems(row.id)))
}

export type ReferenceLists = { categories: string[]; consequences: string[] }
export function referenceLists(): ReferenceLists {
  const names = (table: 'categories' | 'consequences') => (db.prepare(`SELECT name FROM ${table} ORDER BY name`).all() as { name: string }[]).map(r => r.name)
  return { categories: names('categories'), consequences: names('consequences') }
}
