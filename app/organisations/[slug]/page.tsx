import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { DossierCard } from '@/components/dossier-card'
import { SiteFooter, SiteHeader } from '@/components/site-header'
import { publicDossiers } from '@/lib/server/data'
export const dynamic = 'force-dynamic'
import type { Metadata } from 'next'

export async function generateMetadata({ params }: { params: Promise<{slug: string}> }): Promise<Metadata> {
  const { slug } = await params
  const organisation = publicDossiers().find(item => item.organisationSlug === slug)
  if (!organisation) return { title: 'Organisation introuvable — FuckLog' }
  const title = `${organisation.organisation} — Organisation fictive | FuckLog`
  const description = `Observatoire de démonstration pour ${organisation.organisation}, une organisation fictive.`
  return { title, description, openGraph: { title, description } }
}

export default async function OrganisationPage({ params }: {params: Promise<{slug: string}>}) {
 const {slug} = await params; const items = publicDossiers().filter(d=>d.organisationSlug===slug); const d=items[0]; if(!d) notFound()
 return <div id="top"><SiteHeader/><main className="detail-wrap"><Link href="/dossiers" className="back-link"><ArrowLeft size={16}/> RETOUR AUX ORGANISATIONS</Link><div className="section-kicker"><span/> OBSERVATOIRE D’ORGANISATION</div><div className="organisation-heading"><span className="org-logo large">{d.initials}</span><div><h1 className="detail-title">{d.organisation}<span>.</span></h1><p>{d.category} · Organisation fictive</p></div></div><div className="demo-notice">Cette organisation et les chiffres affichés sont fictifs. Les statistiques décrivent uniquement les dossiers présents sur FuckLog.</div><div className="organisation-stats"><div><strong>{items.length}</strong><span>dossier fictif</span></div><div><strong>{d.supports}</strong><span>soutiens fictifs</span></div><div><strong>{d.fucks}</strong><span>expériences similaires fictives</span></div><div><strong>1</strong><span>{d.status}</span></div></div><section className="detail-section"><div className="section-kicker"><span/> LES DOSSIERS</div><h2>Ce qui a été documenté<span className="accent">.</span></h2><div className="card-grid">{items.map(item=><DossierCard key={item.slug} dossier={item}/>)}</div></section></main><SiteFooter/></div>
}
