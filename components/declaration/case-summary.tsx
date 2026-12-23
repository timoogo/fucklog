import type { ReactNode } from 'react'
import { effectiveLocationType, evidenceTypes, locationTypeLabels, type StepId } from '@/lib/dossiers'
import type { DeclarationDraft } from '@/lib/declaration'
import type { EvidenceRecord } from '@/lib/server/cases'
import type { OrganisationOption } from '@/app/declaration-actions'
import { formatDate } from '@/lib/demo-data'
import { cn } from '@/lib/utils'
import { badge, badgePublic, chip, link } from './styles'

const multiline = 'whitespace-pre-line'

export type SummaryData = { draft: DeclarationDraft; organisation: Pick<OrganisationOption, 'name' | 'status' | 'x_handle'> | null; evidence: EvidenceRecord[] }

const empty = <span className="text-muted-foreground italic">Non renseigné</span>
const text = (value: string) => value.trim() ? value : empty
const organisationStatus = { validated: '', provisional: ' (provisoire, à vérifier)', rejected: ' (rejeté : à remplacer)' } as const

/**
 * Récapitulatif complet d'un dossier, sans état : affiché à l'étape Validation (avec `renderEdit` pour revenir à chaque étape)
 * et en lecture seule une fois le dossier soumis ou publié.
 */
export function CaseSummary({ data, renderEdit, headingLevel = 3 }: { data: SummaryData; renderEdit?: (step: StepId, label: string) => ReactNode; headingLevel?: 2 | 3 }) {
  const { draft: d, organisation, evidence } = data
  const H = headingLevel === 2 ? 'h2' : 'h3'
  const section = (step: StepId, title: string, body: ReactNode) => <section className="border-2 border-foreground p-4" aria-labelledby={`resume-${step}`}>
    <div className="mb-[.6rem] flex items-baseline justify-between gap-4 border-b border-muted pb-[.4rem]"><H id={`resume-${step}`} className="m-0 text-[1.15rem] font-extrabold">{title}</H>{renderEdit?.(step, title)}</div>{body}</section>
  const type = effectiveLocationType(d)
  const originals = new Map(evidence.map(e => [e.id, e.name]))
  return <div className="grid gap-4 [&_dd]:m-0 [&_dd]:wrap-anywhere small:[&_dd]:mb-2 [&_dl]:m-0 [&_dl]:grid [&_dl]:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)] [&_dl]:gap-x-4 [&_dl]:gap-y-[.45rem] small:[&_dl]:grid-cols-1 small:[&_dl]:gap-[.1rem] [&_dt]:font-extrabold">
    {section('organisme', 'Organisme', <dl><dt>Organisme</dt><dd>{organisation ? <>{organisation.name}{organisationStatus[organisation.status]}{organisation.x_handle && <> · @{organisation.x_handle}</>}</> : d.organisation.trim() ? <>{d.organisation} (hors catalogue)</> : empty}</dd></dl>)}
    {section('incident', 'Incident', <dl>
      <dt>Catégorie</dt><dd>{text(d.category)}</dd>
      <dt>Conséquences</dt><dd>{d.consequences.length ? d.consequences.join(', ') : empty}</dd>
      <dt>Date</dt><dd>{d.incident_date ? formatDate(d.incident_date) : empty}{d.incident_time && <> à {d.incident_time.replace(':', ' h ')}</>}</dd>
      <dt>Localisation</dt><dd>{type ? <>{locationTypeLabels[type]}{type === 'physical' && <> · {[d.location_name, d.location_address, d.city].filter(Boolean).join(', ') || 'lieu non précisé'}{d.latitude && d.longitude && <> ({d.latitude}, {d.longitude})</>}</>}
        {type === 'digital' && <> · {d.location_name || 'service non précisé'}{d.location_url && <> ({d.location_url})</>}</>}{type === 'other' && d.location_note && <> · {d.location_note}</>}</> : empty}</dd>
    </dl>)}
    {section('recit', 'Récit', <dl>
      <dt>Titre</dt><dd>{text(d.title)}</dd>
      <dt>Description des faits</dt><dd className={multiline}>{text(d.description)}</dd>
      <dt>Conséquences détaillées</dt><dd className={multiline}>{text(d.consequences_detail)}</dd>
      <dt>Attentes envers l’organisme</dt><dd className={multiline}>{text(d.expectations)}</dd>
      <dt>Démarches déjà entreprises</dt><dd className={multiline}>{text(d.steps_taken)}</dd>
      <dt>Mots-clés</dt><dd>{d.keywords.length ? <ul className="flex flex-wrap gap-[.4rem]">{d.keywords.map(k => <li key={k} className={cn(chip, 'pr-[.6rem]')}>{k}</li>)}</ul> : empty}</dd>
    </dl>)}
    {section('preuves', 'Justificatifs', evidence.length === 0 ? <p>Aucun justificatif.</p> : <ul className="m-0 pl-[1.2rem]">{evidence.map(e => <li key={e.id} className="my-[.35rem] wrap-anywhere">
      <a className={link} href={e.kind === 'link' ? e.url : `/api/preuves/${e.id}`} {...(e.kind === 'link' ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}><strong>{e.name}</strong>{e.kind === 'link' && ' (nouvel onglet)'}</a> · {e.kind === 'link' ? 'Lien externe' : evidenceTypes[e.mime as keyof typeof evidenceTypes] ?? e.mime}
      {e.original_id !== null && <> · version anonymisée de « {originals.get(e.original_id) ?? 'original'} »</>}
      {' · '}<span className={cn(badge, e.visibility === 'public' && badgePublic)}>{e.visibility === 'public' ? 'Publiable' : 'Privé'}</span></li>)}</ul>)}
  </div>
}
