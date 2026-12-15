import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { DossierCard } from '@/components/dossier-card'
import { SiteHeader } from '@/components/site-header'
import { publicDossiers } from '@/lib/server/data'
import { cn } from '@/lib/utils'
import { demoNotice, detailSection, detailSectionTitle, detailTitle, detailWrap, kickerSquare, orgLogo, sectionKicker } from '@/components/ui/styles'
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
 return <div><SiteHeader/><main className={detailWrap}><Link href="/dossiers" className="mb-[60px] inline-flex items-center gap-2.5 text-[14px] font-black hover:underline hover:decoration-2 hover:underline-offset-5 mobile:mb-10"><ArrowLeft size={16}/> RETOUR AUX ORGANISATIONS</Link><div className={sectionKicker}><span className={kickerSquare}/> OBSERVATOIRE D’ORGANISATION</div><div className="flex items-center gap-6 mobile:items-start"><span className={cn(orgLogo, 'size-[90px] text-[27px] mobile:size-[60px] mobile:text-[20px]')}>{d.initials}</span><div><h1 className={detailTitle}>{d.organisation}<span className="text-primary">.</span></h1><p className="text-[16px]">{d.category} · Organisation fictive</p></div></div><div className={demoNotice}>Cette organisation et les chiffres affichés sont fictifs. Les statistiques décrivent uniquement les dossiers présents sur FuckLog.</div><div className="flex flex-wrap gap-[60px] border-b-2 border-foreground py-[35px] mobile:gap-[25px]">{([[items.length, 'dossier fictif'], [d.supports, 'soutiens fictifs'], [d.fucks, 'expériences similaires fictives'], [1, d.status]] as const).map(([value, label], i) => <div key={i} className="flex flex-col gap-2 mobile:w-[42%]"><strong className="text-[42px] leading-none font-[1000]">{value}</strong><span className="text-[14px]">{label}</span></div>)}</div><section className={detailSection}><div className={sectionKicker}><span className={kickerSquare}/> LES DOSSIERS</div><h2 className={detailSectionTitle}>Ce qui a été documenté<span className="text-primary">.</span></h2><div className="grid grid-cols-2 border-t-2 border-l-2 border-foreground mobile:grid-cols-[minmax(0,1fr)]">{items.map(item=><DossierCard key={item.slug} dossier={item}/>)}</div></section></main></div>
}
