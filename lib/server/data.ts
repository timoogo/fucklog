import 'server-only'
import db from './db'
import { toPublicDossier, type PublicEvent, type PublishedRow } from '@/lib/dossiers'
import type { Dossier, PublicEvidence } from '@/lib/demo-data'

/** Projette sans données privées les dossiers publiés ou, avec `caseId`, ce seul dossier quel que soit son statut. */
function projectDossiers(caseId: number | null): Dossier[] {
  const filter = caseId === null ? "dossiers.status='published'" : 'dossiers.id=?', params = caseId === null ? [] : [caseId]
  const rows = db.prepare(`SELECT id,title,description,organisation,category,incident_date,city,latitude,longitude,published_at,location_type,location_name,keywords,consequences FROM dossiers WHERE ${filter} ORDER BY published_at DESC, id DESC`).all(...params) as unknown as PublishedRow[]
  const events = db.prepare(`SELECT events.dossier_id, events.date, events.kind FROM events JOIN dossiers ON dossiers.id=events.dossier_id WHERE ${filter}`).all(...params) as unknown as (PublicEvent & { dossier_id: number })[]
  const evidence = db.prepare(`SELECT evidence.dossier_id, COUNT(*) AS count FROM evidence JOIN dossiers ON dossiers.id=evidence.dossier_id WHERE ${filter} GROUP BY evidence.dossier_id`).all(...params) as unknown as { dossier_id: number; count: number }[]
  // Only items their owner explicitly made public; an original with an anonymised version can never be public (see setEvidenceVisibility).
  const shared = db.prepare(`SELECT evidence.dossier_id, evidence.id, evidence.kind, evidence.name, evidence.mime, evidence.url FROM evidence JOIN dossiers ON dossiers.id=evidence.dossier_id WHERE ${filter} AND evidence.visibility='public' ORDER BY evidence.id`).all(...params) as unknown as (PublicEvidence & { dossier_id: number })[]
  const publicItems = (id: number): PublicEvidence[] => shared.filter(e => e.dossier_id === id).map(e => ({ id: e.id, kind: e.kind, name: e.name, mime: e.mime, url: e.url }))
  return rows.map(row => toPublicDossier(row, events.filter(e => e.dossier_id === row.id), evidence.find(e => e.dossier_id === row.id)?.count ?? 0, publicItems(row.id)))
}

/** Seule source de l'observatoire public. */
export const publicDossiers = () => projectDossiers(null)

/**
 * Ce que la publication d'un dossier expose, par la même projection que l'observatoire : l'aperçu de la modération ne peut pas s'en écarter.
 * Ne vérifie aucun droit : réservé aux pages qui ont déjà contrôlé l'accès au dossier.
 */
export const publicationPreview = (caseId: number): Dossier | null => projectDossiers(caseId)[0] ?? null

export type ReferenceLists = { categories: string[]; consequences: string[] }
export function referenceLists(): ReferenceLists {
  const names = (table: 'categories' | 'consequences') => (db.prepare(`SELECT name FROM ${table} ORDER BY name`).all() as { name: string }[]).map(r => r.name)
  return { categories: names('categories'), consequences: names('consequences') }
}
