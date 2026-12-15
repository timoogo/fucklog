import Link from 'next/link'
import type { Dossier } from '@/lib/demo-data'
import { cn } from '@/lib/utils'

const list = 'flex flex-wrap gap-1.5'
const tag = 'inline-block border border-foreground bg-background px-[7px] py-[3px] font-mono text-[13px] leading-[1.3] font-bold text-foreground hover:underline hover:underline-offset-3'

/**
 * Conséquences et mots-clés d'un dossier, chacun lié à la sélection filtrée correspondante.
 * `limit` réduit la densité dans les listes ; la page du dossier les montre tous.
 */
export function DossierTags({ dossier, limit }: { dossier: Pick<Dossier, 'keywords' | 'consequences'>; limit?: number }) {
  const consequences = dossier.consequences.slice(0, limit), keywords = dossier.keywords.slice(0, limit)
  if (!consequences.length && !keywords.length) return null
  return <div className="mt-3.5 flex flex-wrap gap-x-3.5 gap-y-2">
    {consequences.length > 0 && <ul aria-label="Conséquences" className={list}>{consequences.map(c => <li key={c}><Link href={`/dossiers?consequence=${encodeURIComponent(c)}`} className={cn(tag, 'bg-foreground text-background')}>{c}</Link></li>)}</ul>}
    {keywords.length > 0 && <ul aria-label="Mots-clés" className={list}>{keywords.map(k => <li key={k}><Link href={`/dossiers?motcle=${encodeURIComponent(k)}`} className={tag}>#{k}</Link></li>)}</ul>}
  </div>
}

/** Nombre de justificatifs, quand il y en a : seuls ceux rendus publics sont consultables. */
export const evidenceLabel = (d: Pick<Dossier, 'evidenceCount' | 'publicEvidence'>) => d.evidenceCount === 0 ? null
  : `${d.evidenceCount} justificatif${d.evidenceCount > 1 ? 's' : ''}${d.publicEvidence.length ? `, dont ${d.publicEvidence.length} consultable${d.publicEvidence.length > 1 ? 's' : ''}` : ''}`
