import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/components/site-header'
import { publicDossiers } from '@/lib/server/data'
import { ShareDossier } from '@/components/share-dossier'
import { formatDate } from '@/lib/demo-data'
import { DossierTags } from '@/components/dossier-tags'
import { asideBox, asideLabel, demoNotice, detailSection, detailSectionTitle, detailText, detailTitle, detailWrap, sectionKicker, textLink } from '@/components/ui/styles'
export const dynamic = 'force-dynamic'

export default async function DossierPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const d = publicDossiers().find(x => x.slug === slug)
  if (!d) notFound()
  return <div><SiteHeader/><main className={detailWrap}><Link href="/dossiers">← RETOUR AUX DOSSIERS</Link><div className="grid grid-cols-[minmax(0,1fr)_330px] gap-[70px] tablet:grid-cols-[minmax(0,1fr)_280px] tablet:gap-[30px] mobile:grid-cols-[minmax(0,1fr)]"><article>
    <div className={sectionKicker}>DOSSIER DE TEST · {d.category}</div>
    <h1 className={detailTitle}>{d.title}<span className="text-primary">.</span></h1>
    <p>Publié le {d.date} · {d.location}{d.incidentDate && <> · Incident du {formatDate(d.incidentDate)}</>}</p>
    {d.onlineService?.url && <p>Service concerné : <a href={d.onlineService.url} target="_blank" rel="noopener noreferrer nofollow" className={textLink}>{d.onlineService.name} (nouvel onglet)</a></p>}
    <DossierTags dossier={d}/>
    <p className={demoNotice}>Environnement local : ce contenu doit être une donnée de test. Un témoignage ne constitue pas un fait vérifié.</p>
    <section className={detailSection}><h2 className={detailSectionTitle}>Ce qu’il s’est passé</h2>{d.narrative.map((p, i) => <p key={i} className={detailText}>{p}</p>)}</section>
    <section className={detailSection}><h2 className={detailSectionTitle}>Démarches et réponses</h2>{d.statusHistory.length === 0 ? <p className={detailText}>Aucune démarche datée n’a été renseignée.</p> : <ol>{d.statusHistory.map((step, i) => <li key={i} className="flex items-start gap-[15px]"><span className="mt-1.5 inline-block size-2 shrink-0 bg-primary" aria-hidden="true"/><p className={`my-[7px] ${detailText}`}>{step.date ? formatDate(step.date) : 'Date inconnue'} · {step.status}</p></li>)}</ol>}</section>
    <section className={detailSection}><h2 className={detailSectionTitle}>Documents</h2>
      {d.publicEvidence.length > 0 && <ul>{d.publicEvidence.map(e => <li key={e.id}><a className={textLink} href={e.kind === 'link' ? e.url : `/api/preuves/${e.id}?apercu=1`} target="_blank" rel={e.kind === 'link' ? 'noopener noreferrer nofollow' : 'noopener'}>{e.name} (nouvel onglet)</a></li>)}</ul>}
      <p className={detailText}>{d.evidenceCount === 0 ? 'Aucune pièce justificative n’a été transmise.' : d.publicEvidence.length === 0 ? 'Des pièces justificatives ont été transmises à la modération. Elles restent privées.' : 'Seules les pièces que le contributeur a choisi de rendre publiques sont consultables ; les autres restent privées.'}</p></section>
  </article><aside className="flex flex-col gap-[15px]"><div className={asideBox}><span className={asideLabel}>ORGANISATION CONCERNÉE</span><p><Link href={`/organisations/${d.organisationSlug}`}>{d.organisation}</Link></p><p>{d.status}</p></div><ShareDossier title={d.title} organisation={d.organisation}/></aside></div></main></div>
}
