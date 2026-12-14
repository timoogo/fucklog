import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SiteFooter, SiteHeader } from '@/components/site-header'
import { publicDossiers } from '@/lib/server/data'
import { ShareDossier } from '@/components/share-dossier'
import { formatDate } from '@/lib/demo-data'
export const dynamic = 'force-dynamic'

export default async function DossierPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const d = publicDossiers().find(x => x.slug === slug)
  if (!d) notFound()
  return <div id="top"><SiteHeader/><main className="detail-wrap"><Link href="/dossiers">← RETOUR AUX DOSSIERS</Link><div className="detail-grid"><article>
    <div className="section-kicker">DOSSIER DE TEST · {d.category}</div>
    <h1 className="detail-title">{d.title}<span>.</span></h1>
    <p>Publié le {d.date} · {d.location}{d.incidentDate && <> · Incident du {formatDate(d.incidentDate)}</>}</p>
    <p className="demo-notice">Environnement local : ce contenu doit être une donnée de test. Un témoignage ne constitue pas un fait vérifié.</p>
    <section className="detail-section"><h2>Ce qu’il s’est passé</h2>{d.narrative.map((p, i) => <p key={i}>{p}</p>)}</section>
    <section className="detail-section"><h2>Démarches et réponses</h2>{d.statusHistory.length === 0 ? <p>Aucune démarche datée n’a été renseignée.</p> : <ol>{d.statusHistory.map((step, i) => <li key={i} className="timeline"><span className="live-dot" aria-hidden="true"/><p>{step.date ? formatDate(step.date) : 'Date inconnue'} · {step.status}</p></li>)}</ol>}</section>
    <section className="detail-section"><h2>Documents</h2><p>{d.evidence === 'available' ? 'Des pièces justificatives ont été transmises à la modération.' : 'Aucune pièce justificative n’a été transmise.'} Les pièces restent privées.</p></section>
  </article><aside className="detail-aside"><div className="aside-box"><span className="aside-label">ORGANISATION CONCERNÉE</span><p><Link href={`/organisations/${d.organisationSlug}`}>{d.organisation}</Link></p><p>{d.status}</p></div><ShareDossier title={d.title} organisation={d.organisation}/></aside></div></main><SiteFooter/></div>
}
