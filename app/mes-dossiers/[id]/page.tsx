import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/server/auth'
import { CaseServiceError, getCase, listEvents, listEvidence, type CaseRecord } from '@/lib/server/cases'
import { referenceLists } from '@/lib/server/data'
import { getOrganisation, listOrganizations } from '@/lib/server/organisations'
import { addEvent, deleteEvent, moderate, saveDossier, submitDossier } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { CaseSummary } from '@/components/declaration/case-summary'
import { DeclarationWizard } from '@/components/declaration/declaration-wizard'
import { emptyDraft, parseStep, type DeclarationDraft } from '@/lib/declaration'
import { adminCanEdit, eventKindLabels, missingForSubmission, ownerCanEdit, slugify, statusLabels } from '@/lib/dossiers'
import { alertNotice, button, focusRing, form, formControl, formLabel, heading, hint, inlineForm, link, listItem, notice, page, pageTitle, pageTitleDot } from '@/components/ui/account-styles'

type SearchParams = { erreur?: string; enregistre?: string; soumis?: string; etape?: string }

const toDraft = (c: CaseRecord): DeclarationDraft => ({
  ...(Object.fromEntries(Object.keys(emptyDraft).map(key => [key, key in c ? c[key as keyof CaseRecord] : emptyDraft[key as keyof DeclarationDraft]])) as DeclarationDraft),
  latitude: c.latitude === null ? '' : String(c.latitude), longitude: c.longitude === null ? '' : String(c.longitude),
  keywords: c.keywords, consequences: c.consequences, organisation_id: c.organisation_id, location_type: c.location_type,
})

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const user = await requireUser(), id = Number((await params).id), p = await searchParams
  const actor = { userId: user.id, isAdmin: user.role === 'admin' }
  let d: CaseRecord
  try { d = getCase(actor, id) } catch (error) { if (error instanceof CaseServiceError) notFound(); throw error }
  const isOwner = d.owner_id === user.id, isAdmin = user.role === 'admin'
  const ownerEditing = isOwner && ownerCanEdit(d.status)
  const evidence = listEvidence(actor, id), events = listEvents(actor, id)
  const org = d.organisation_id === null ? null : getOrganisation(d.organisation_id)
  const organisation = org && { id: org.id, name: org.name, status: org.status, x_handle: org.x_handle, aliases: org.aliases, website: org.website }
  const draft = toDraft(d)
  const missing = missingForSubmission(d)
  const canModerate = isAdmin && (d.status === 'submitted' || d.status === 'published')
  const constituted = d.status !== 'draft'

  return <main className={page}><AccountNav user={user} current={null}/>
    <p><Link className={link} href={isOwner ? '/mes-dossiers' : '/admin'}>← {isOwner ? 'MES DOSSIERS' : 'ADMINISTRATION'}</Link></p>
    <h1 className={pageTitle}>{d.title || (ownerEditing && d.status === 'draft' ? 'NOUVELLE DÉCLARATION' : 'DOSSIER')}<span className={pageTitleDot}>.</span></h1>
    <p>Statut : <strong>{statusLabels[d.status]}</strong>{!isOwner && <> · Dossier d’un contributeur</>}{d.status === 'published' && <> · <Link className={link} href={`/dossiers/${d.id}-${slugify(d.title)}`}>Voir la page publique ↗</Link></>}</p>
    {p.erreur && <p role="alert" className={alertNotice}>{p.erreur}</p>}
    {p.enregistre && <p role="status" className={notice}>Dossier enregistré.</p>}
    {p.soumis && <p role="status" className={notice}>Dossier soumis : il sera examiné par la modération avant toute publication.</p>}
    {d.status === 'rejected' && d.moderation_note && <div className={notice}><h2 className={heading}>MOTIF DU REFUS</h2><p>{d.moderation_note}</p>{isOwner && <p>Corrigez le dossier puis soumettez-le à nouveau.</p>}</div>}
    {d.status === 'submitted' && isOwner && <p className={notice}>Le dossier est en cours d’examen et n’est plus modifiable.</p>}

    {ownerEditing ? <DeclarationWizard caseId={id} revision={d.revision} status={d.status} initialStep={parseStep(p.etape)} draft={draft} organisation={organisation} evidence={evidence} {...referenceLists()}/> : <>
      {canModerate && <section aria-labelledby="moderation"><h2 className={heading} id="moderation">MODÉRATION</h2>
        <p className={hint}>Relisez le récit, les justificatifs et la chronologie. La publication expose le titre, la description, l’organisme, la catégorie, les conséquences, les mots-clés, la date de l’incident, la ville ou le service en ligne, une position arrondie, les justificatifs marqués publiables et les dates des démarches et réponses. L’heure, l’adresse, les précisions et les justificatifs privés ne sont jamais publiés. Supprimez toute information personnelle avant d’approuver.</p>
        <form action={moderate} className={form}><input type="hidden" name="id" value={d.id}/><label className={formLabel}>Motif du refus (transmis au contributeur, requis pour refuser)<textarea className={formControl} name="note" rows={3} maxLength={2000}/></label>
          <div>{d.status === 'submitted' && <button className={button} name="decision" value="approve" disabled={missing.length > 0}>APPROUVER ET PUBLIER</button>} <button className={button} name="decision" value="reject">{d.status === 'published' ? 'RETIRER LA PUBLICATION' : 'REFUSER'}</button></div></form></section>}
      <h2 className={heading}>LE DOSSIER</h2>
      <CaseSummary data={{ draft, organisation, evidence }}/>
      {isAdmin && adminCanEdit(d.status) && <section aria-labelledby="correction"><h2 className={heading} id="correction">CORRECTION PAR LA MODÉRATION</h2>
        <p className={hint}>Pour retirer une information personnelle du texte public avant publication.</p>
        <form action={saveDossier} className={form}><input type="hidden" name="id" value={id}/>
          <label className={formLabel}>Titre<input className={formControl} name="title" defaultValue={d.title} maxLength={200}/></label>
          <label className={formLabel}>Description<textarea className={formControl} name="description" defaultValue={d.description} maxLength={20000} rows={8}/></label>
          <label className={formLabel}>Organisme<input className={formControl} name="organisation" list="organismes" defaultValue={d.organisation} maxLength={200}/></label><datalist id="organismes">{listOrganizations().map(x => <option key={x} value={x}/>)}</datalist>
          <label className={formLabel}>Ville<input className={formControl} name="city" defaultValue={d.city} maxLength={120}/></label>
          <button className={button}>ENREGISTRER</button></form></section>}
    </>}

    <section id="suite-du-dossier" aria-labelledby="chronologie" tabIndex={-1} className={focusRing}>
      <h2 className={heading} id="chronologie">CHRONOLOGIE, DÉMARCHES ET RÉPONSES</h2>
      <p className={hint}>Seuls le type et la date des démarches, réponses et résolutions apparaissent publiquement ; les descriptions restent privées.</p>
      {events.length === 0 ? <p>Aucun événement.</p> : <ol>{events.map(e => <li className={listItem} key={e.id}><strong>{e.date} · {eventKindLabels[e.kind] ?? e.kind}</strong> — {e.description}
        {ownerEditing && <form action={deleteEvent} className={inlineForm}><input type="hidden" name="id" value={id}/><input type="hidden" name="eventId" value={e.id}/><button className={button} aria-label={`Supprimer l’événement du ${e.date}`}>SUPPRIMER</button></form>}</li>)}</ol>}
      {ownerEditing && <form action={addEvent} className={form}><input type="hidden" name="id" value={id}/><label className={formLabel}>Date de l’événement<input className={formControl} type="date" name="date" required/></label>
        <label className={formLabel}>Type<select className={formControl} name="kind">{Object.entries(eventKindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className={formLabel}>Description de l’événement<textarea className={formControl} name="description" required maxLength={5000} rows={3}/></label><button className={button}>AJOUTER À LA CHRONOLOGIE</button></form>}
    </section>

    {ownerEditing && constituted && <section aria-labelledby="soumission"><h2 className={heading} id="soumission">SOUMISSION</h2>
      <p className={hint}>Facultatif : votre dossier reste privé tant que vous ne le soumettez pas. La modération le relira avant toute publication.</p>
      {missing.length > 0 ? <p>Pour soumettre, complétez : {missing.join(', ')}.</p> : <p>Le dossier est complet. Une fois soumis, il n’est plus modifiable pendant l’examen.</p>}
      <form action={submitDossier}><input type="hidden" name="id" value={id}/><button className={button}>SOUMETTRE À LA MODÉRATION</button></form></section>}
  </main>
}
