import Link from 'next/link'
import { ArrowUpRight, Heart, MessageSquareWarning } from 'lucide-react'
import type { Dossier } from '@/lib/demo-data'

import { DossierTags, evidenceLabel } from '@/components/dossier-tags'

export function DossierCard({ dossier }: { dossier: Dossier }) {
  return <article className="dossier-card"><div className="card-top"><Link className="org-ident" href={`/organisations/${dossier.organisationSlug}`}><span className="org-logo">{dossier.initials}</span><span><strong>{dossier.organisation}</strong><small>{dossier.category}</small></span></Link><span className="status"><i/> {dossier.status}</span></div><Link href={`/dossiers/${dossier.slug}`} className="card-title"><h3>{dossier.title}</h3><ArrowUpRight size={20}/></Link><p>{dossier.excerpt}</p><DossierTags dossier={dossier} limit={3}/><div className="card-bottom"><span>{dossier.date} · {dossier.location}{evidenceLabel(dossier) && <> · {evidenceLabel(dossier)}</>}</span><span className="card-reactions"><span role="img" aria-label={`${dossier.supports} soutiens fictifs`}><Heart size={15} aria-hidden="true"/> {dossier.supports}</span><span role="img" aria-label={`${dossier.fucks} expériences similaires fictives`}><MessageSquareWarning size={15} aria-hidden="true"/> {dossier.fucks}</span></span></div></article>
}
