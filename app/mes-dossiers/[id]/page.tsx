import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/server/auth'
import db from '@/lib/server/db'
import { referenceLists } from '@/lib/server/data'
import { listOrganizations } from '@/lib/server/organisations'
import { addEvent, addEvidence, deleteEvent, deleteEvidence, moderate, saveDossier, submitDossier } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { adminCanEdit, eventKindLabels, evidenceTypes, missingForSubmission, ownerCanEdit, slugify, statusLabels, type DossierStatus, type EventKind } from '@/lib/dossiers'

type Row = { id: number; owner_id: number; title: string; description: string; organisation: string; category: string; incident_date: string; city: string; latitude: number | null; longitude: number | null; status: DossierStatus; moderation_note: string; published_at: string | null; owner_email: string }
type SearchParams = { erreur?: string; enregistre?: string; soumis?: string }

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const user = await requireUser(), id = Number((await params).id), p = await searchParams
  const d = db.prepare('SELECT dossiers.*, users.email AS owner_email FROM dossiers JOIN users ON users.id=dossiers.owner_id WHERE dossiers.id=?').get(id) as Row | undefined
  const isOwner = d?.owner_id === user.id, isAdmin = user.role === 'admin'
  if (!d || (!isOwner && !isAdmin)) notFound()

  const ownerEditing = isOwner && ownerCanEdit(d.status)
  const editable = ownerEditing || (isAdmin && adminCanEdit(d.status))
  const files = db.prepare('SELECT id,name,mime,length(content) AS size FROM evidence WHERE dossier_id=? ORDER BY id').all(id) as { id: number; name: string; mime: string; size: number }[]
  const events = db.prepare('SELECT id,date,kind,description FROM events WHERE dossier_id=? ORDER BY date,id').all(id) as { id: number; date: string; kind: EventKind; description: string }[]
  const refs = referenceLists()
  const missing = missingForSubmission(d)
  const canModerate = isAdmin && (d.status === 'submitted' || d.status === 'published')

  return <main className="local-wrap"><AccountNav user={user} current={null}/>
    <p><Link href={isOwner ? '/mes-dossiers' : '/admin'}>← {isOwner ? 'MES DOSSIERS' : 'ADMINISTRATION'}</Link></p>
    <h1>{d.title || 'DOSSIER'}<span>.</span></h1>
    <p>Statut : <strong>{statusLabels[d.status]}</strong>{!isOwner && <> · Contributeur : {d.owner_email}</>}{d.status === 'published' && <> · <Link href={`/dossiers/${d.id}-${slugify(d.title)}`}>Voir la page publique ↗</Link></>}</p>
    {p.erreur && <p role="alert" className="local-notice">{p.erreur}</p>}
    {p.enregistre && <p role="status" className="local-notice">Dossier enregistré.</p>}
    {p.soumis && <p role="status" className="local-notice">Dossier soumis : il sera examiné par la modération avant toute publication.</p>}
    {d.status === 'rejected' && d.moderation_note && <div className="local-notice"><h2>MOTIF DU REFUS</h2><p>{d.moderation_note}</p>{isOwner && <p>Corrigez le dossier puis soumettez-le à nouveau.</p>}</div>}
    {d.status === 'submitted' && isOwner && <p className="local-notice">Le dossier est en cours d’examen et n’est plus modifiable.</p>}

    {canModerate && <section aria-labelledby="moderation"><h2 id="moderation">MODÉRATION</h2>
      <p className="local-hint">Relisez le récit, les preuves et la chronologie. La publication expose le titre, la description, l’organisme, la catégorie, la date de l’incident, la ville, une position arrondie et les dates des démarches et réponses. Supprimez toute information personnelle avant d’approuver.</p>
      <form action={moderate} className="local-form"><input type="hidden" name="id" value={d.id}/><label>Motif du refus (transmis au contributeur, requis pour refuser)<textarea name="note" rows={3} maxLength={2000}/></label>
        <div>{d.status === 'submitted' && <button name="decision" value="approve" disabled={missing.length > 0}>APPROUVER ET PUBLIER</button>} <button name="decision" value="reject">{d.status === 'published' ? 'RETIRER LA PUBLICATION' : 'REFUSER'}</button></div></form></section>}

    <h2>LE DOSSIER</h2>
    <form action={saveDossier} className="local-form"><input type="hidden" name="id" value={id}/>
      <label>Titre<input name="title" defaultValue={d.title} maxLength={200} disabled={!editable}/></label>
      <label>Description<textarea name="description" defaultValue={d.description} maxLength={20000} rows={8} disabled={!editable} aria-describedby="description-aide"/></label>
      <p id="description-aide" className="local-hint">Séparez les paragraphes par une ligne vide. N’indiquez aucun nom, adresse ou numéro personnel.</p>
      <label>Organisme<input name="organisation" list="organismes" defaultValue={d.organisation} maxLength={200} disabled={!editable}/></label><datalist id="organismes">{listOrganizations().map(x => <option key={x} value={x}/>)}</datalist>
      <label>Catégorie<input name="category" list="categories" defaultValue={d.category} maxLength={100} disabled={!editable}/></label><datalist id="categories">{refs.categories.map(x => <option key={x} value={x}/>)}</datalist>
      <label>Date de l’incident<input name="incident_date" type="date" defaultValue={d.incident_date} disabled={!editable}/></label>
      <label>Ville<input name="city" defaultValue={d.city} maxLength={120} disabled={!editable}/></label>
      <p id="coordonnees-aide" className="local-hint">Pour la carte, indiquez les coordonnées approximatives de la ville (par exemple 48.86 et 2.35 pour Paris), jamais une adresse personnelle. Elles sont arrondies à la publication.</p>
      <label>Latitude<input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={d.latitude ?? ''} disabled={!editable} aria-describedby="coordonnees-aide"/></label>
      <label>Longitude<input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={d.longitude ?? ''} disabled={!editable} aria-describedby="coordonnees-aide"/></label>
      {editable && <button>ENREGISTRER</button>}</form>

    <h2>PREUVES PRIVÉES</h2>
    <p className="local-hint">Les pièces ne sont jamais publiées : seules vous et la modération y avez accès.</p>
    {files.length === 0 ? <p>Aucune pièce.</p> : <ul>{files.map(file => <li key={file.id}><a href={`/api/preuves/${file.id}`}>{file.name}</a> <span className="local-hint">({evidenceTypes[file.mime as keyof typeof evidenceTypes] ?? file.mime}, {Math.ceil(file.size / 1024)} Ko)</span>{file.mime !== 'text/plain' && !file.mime.includes('word') && <> · <a href={`/api/preuves/${file.id}?apercu=1`} target="_blank" rel="noopener">Aperçu de {file.name} (nouvel onglet)</a></>}
      {ownerEditing && <form action={deleteEvidence} className="local-inline"><input type="hidden" name="id" value={id}/><input type="hidden" name="evidenceId" value={file.id}/><button aria-label={`Supprimer ${file.name}`}>SUPPRIMER</button></form>}</li>)}</ul>}
    {ownerEditing && <form action={addEvidence} className="local-form"><input type="hidden" name="id" value={id}/><label>Ajouter une pièce (PNG, JPEG, WebP, PDF, texte ou Word, 5 Mo maximum)<input type="file" name="file" accept="image/png,image/jpeg,image/webp,application/pdf,text/plain,.docx" required/></label><button>AJOUTER LA PREUVE</button></form>}

    <h2>CHRONOLOGIE, DÉMARCHES ET RÉPONSES</h2>
    <p className="local-hint">Seuls le type et la date des démarches, réponses et résolutions apparaissent publiquement ; les descriptions restent privées.</p>
    {events.length === 0 ? <p>Aucun événement.</p> : <ol>{events.map(e => <li key={e.id}><strong>{e.date} · {eventKindLabels[e.kind] ?? e.kind}</strong> — {e.description}
      {ownerEditing && <form action={deleteEvent} className="local-inline"><input type="hidden" name="id" value={id}/><input type="hidden" name="eventId" value={e.id}/><button aria-label={`Supprimer l’événement du ${e.date}`}>SUPPRIMER</button></form>}</li>)}</ol>}
    {ownerEditing && <form action={addEvent} className="local-form"><input type="hidden" name="id" value={id}/><label>Date de l’événement<input type="date" name="date" required/></label>
      <label>Type<select name="kind">{Object.entries(eventKindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Description de l’événement<textarea name="description" required maxLength={5000} rows={3}/></label><button>AJOUTER À LA CHRONOLOGIE</button></form>}

    {ownerEditing && <section aria-labelledby="soumission"><h2 id="soumission">SOUMISSION</h2>
      {missing.length > 0 ? <p>Pour soumettre, complétez et enregistrez : {missing.join(', ')}.</p> : <p>Le dossier est complet. Une fois soumis, il n’est plus modifiable pendant l’examen.</p>}
      <form action={submitDossier}><input type="hidden" name="id" value={id}/><button>SOUMETTRE À LA MODÉRATION</button></form></section>}
  </main>
}
