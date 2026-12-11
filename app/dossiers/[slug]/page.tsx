import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, Heart, MessageSquareWarning } from 'lucide-react'
import { SiteFooter, SiteHeader } from '@/components/site-header'
import { dossiers } from '@/lib/demo-data'
import { ShareDossier } from '@/components/share-dossier'
import type { Metadata } from 'next'

export async function generateMetadata({ params }: { params: Promise<{slug: string}> }): Promise<Metadata> {
  const { slug } = await params
  const dossier = dossiers.find(item => item.slug === slug)
  if (!dossier) return { title: 'Dossier introuvable — FuckLog' }
  const title = `${dossier.title} — Exemple fictif | FuckLog`
  const description = `Dossier de démonstration fictif : ${dossier.excerpt}`
  return { title, description, openGraph: { title, description } }
}

export default async function DossierPage({ params }: { params: Promise<{slug: string}> }) {
 const {slug} = await params; const d = dossiers.find(item => item.slug === slug); if (!d) notFound()
 return <div id="top"><SiteHeader/><main className="detail-wrap"><Link className="back-link" href="/dossiers"><ArrowLeft size={16}/> RETOUR AUX DOSSIERS</Link><div className="detail-grid"><article><div className="section-kicker"><span/> DOSSIER FICTIF · {d.category.toUpperCase()}</div><h1 className="detail-title">{d.title}<span>.</span></h1><p className="detail-lead">{d.excerpt}</p><div className="detail-meta"><span>Publié le {d.date}</span><span>À {d.location}</span><span>Par le collectif FuckLog</span></div><div className="demo-notice">Ce dossier est une démonstration fictive. Aucun des faits ou organismes présentés n’est réel.</div><section className="detail-section"><div className="section-kicker"><span/> LE TÉMOIGNAGE</div><h2>Ce qu’il s’est passé</h2>{d.narrative.map(p=><p key={p}>{p}</p>)}<p className="muted-note">Ce récit illustre un témoignage soumis, et non une information vérifiée indépendamment.</p></section><section className="detail-section"><div className="section-kicker"><span/> LES ÉLÉMENTS</div><h2>Documents & réponses</h2><p>Pour cet exemple fictif, aucun document ni réponse n’a été ajouté. On ne va pas en inventer.</p></section><section className="detail-section"><div className="section-kicker"><span/> SUIVI DU DOSSIER</div><h2>Chronologie</h2><div className="timeline"><span className="live-dot"/><div><strong>Publication du dossier fictif</strong><p>{d.date} · Exemple créé pour la démonstration.</p></div></div><p className="muted-note">Historique public : aucune modification dans cet exemple.</p></section></article><aside className="detail-aside"><div className="aside-box"><span className="aside-label">ORGANISATION CONCERNÉE</span><Link className="org-ident" href={`/organisations/${d.organisationSlug}`}><span className="org-logo">{d.initials}</span><span><strong>{d.organisation}</strong><small>Voir son observatoire <ArrowUpRight size={13}/></small></span></Link><div className="aside-divider"/><span className="aside-label">STATUT DU DOSSIER</span><div className="status"><i/> {d.status}</div></div><div className="aside-box"><span className="aside-label">MOBILISATION FICTIVE</span><p className="aside-count"><Heart size={17}/> {d.supports} soutiens</p><p className="aside-count"><MessageSquareWarning size={17}/> {d.fucks} expériences similaires</p><p className="muted-note">Les réactions et signalements ne sont pas encore activés. Ces chiffres sont fictifs.</p></div><ShareDossier title={d.title}/></aside></div></main><SiteFooter/></div>
}
