import Link from 'next/link'
import { ArrowUpRight, Heart, MessageSquareWarning } from 'lucide-react'
import type { Dossier } from '@/lib/demo-data'

import { DossierTags, evidenceLabel } from '@/components/dossier-tags'
import { cn } from '@/lib/utils'
import { detailText, orgLogo } from '@/components/ui/styles'

const reaction = 'flex items-center gap-2'

// The excerpt keeps the detail-section text style: the cards only appear inside a section of the organisation page.
export function DossierCard({ dossier }: { dossier: Dossier }) {
  return <article className="flex min-h-[260px] flex-col border-r-2 border-b-2 border-foreground bg-background p-[26px] mobile:min-h-[235px]"><div className="flex items-center justify-between gap-4 mobile:items-start tiny:flex-wrap"><Link className="flex min-w-0 items-center gap-3" href={`/organisations/${dossier.organisationSlug}`}><span className={cn(orgLogo, 'size-[46px] text-[14px]')}>{dossier.initials}</span><span><strong className="block text-[15px] font-black">{dossier.organisation}</strong><small className="mt-1 block text-[14px] text-muted-foreground">{dossier.category}</small></span></Link><span className="inline-flex items-center gap-[7px] border border-foreground px-[9px] py-[7px] font-mono text-[14px] font-bold whitespace-nowrap mobile:whitespace-normal"><i className="inline-block size-2 shrink-0 bg-primary"/> {dossier.status}</span></div><Link href={`/dossiers/${dossier.slug}`} className="mt-[30px] flex justify-between gap-5 hover:underline hover:decoration-primary hover:underline-offset-4"><h3 className="text-[length:clamp(23px,2.4vw,32px)] leading-[1.05] font-black tracking-[-.055em]">{dossier.title}</h3><ArrowUpRight size={20} className="shrink-0"/></Link><p className={detailText}>{dossier.excerpt}</p><DossierTags dossier={dossier} limit={3}/><div className="mt-auto flex items-center justify-between gap-4 pt-5 font-mono text-[14px] font-bold"><span>{dossier.date} · {dossier.location}{evidenceLabel(dossier) && <> · {evidenceLabel(dossier)}</>}</span><span className="flex items-center gap-[18px]"><span className={reaction} role="img" aria-label={`${dossier.supports} soutiens fictifs`}><Heart size={15} aria-hidden="true"/> {dossier.supports}</span><span className={reaction} role="img" aria-label={`${dossier.fucks} expériences similaires fictives`}><MessageSquareWarning size={15} aria-hidden="true"/> {dossier.fucks}</span></span></div></article>
}
