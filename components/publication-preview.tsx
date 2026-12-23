import { formatDate, type Dossier } from '@/lib/demo-data'
import { heading, hint, notice } from '@/components/ui/account-styles'

const degrees = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const none = 'Aucun'

/** For moderation: every piece of information the public page, lists and map get from this dossier. `dossier` is the public projection itself. */
export function PublicationPreview({ dossier: d, published }: { dossier: Dossier; published: boolean }) {
  const { latitude, longitude } = d.geography
  const privateCount = d.evidenceCount - d.publicEvidence.length
  return <section aria-labelledby="apercu-publication"><h2 className={heading} id="apercu-publication">{published ? 'CE QUI EST PUBLIÉ' : 'CE QUI SERA PUBLIÉ'}</h2>
    <p className={hint}>Ces informations, et elles seules, sont publiques une fois le dossier approuvé, avec la date de publication.</p>
    <dl className={`${notice} grid grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)] gap-x-4 gap-y-[.45rem] small:grid-cols-1 [&_dd]:wrap-anywhere [&_dt]:font-extrabold`}>
      <dt>Titre</dt><dd>{d.title}</dd>
      <dt>Récit</dt><dd className="whitespace-pre-line">{d.narrative.join('\n\n')}</dd>
      <dt>Organisme</dt><dd>{d.organisation}</dd>
      <dt>Catégorie</dt><dd>{d.category}</dd>
      <dt>Conséquences</dt><dd>{d.consequences.join(', ') || 'Aucune'}</dd>
      <dt>Mots-clés</dt><dd>{d.keywords.join(', ') || none}</dd>
      <dt>Date de l’incident</dt><dd>{d.incidentDate ? formatDate(d.incidentDate) : 'Aucune'}</dd>
      <dt>Lieu</dt><dd>{d.location}</dd>
      <dt>Position sur la carte</dt><dd>{latitude === null || longitude === null ? 'Aucune : le dossier n’apparaît pas sur la carte.' : <>{degrees.format(latitude)} ; {degrees.format(longitude)} (latitude ; longitude), arrondie à 0,1 degré, soit environ 10 km</>}</dd>
      <dt>Démarches et réponses</dt><dd>{d.statusHistory.length === 0 ? 'Aucune' : <ul>{d.statusHistory.map((s, i) => <li key={i}>{s.date ? formatDate(s.date) : 'Date inconnue'} · {s.status}</li>)}</ul>}</dd>
      <dt>Statut affiché</dt><dd>{d.status}</dd>
      <dt>Justificatifs</dt><dd>{d.publicEvidence.length === 0 ? <p>Aucun n’est public.</p> : <ul>{d.publicEvidence.map(e => <li key={e.id}>{e.name}{e.kind === 'link' && ` (${e.url})`}</li>)}</ul>}
        {privateCount > 0 && <p>{privateCount} {d.publicEvidence.length > 0 ? `autre${privateCount > 1 ? 's' : ''} ` : ''}{privateCount > 1 ? 'restent privés' : 'reste privé'} ; seul leur nombre est public.</p>}</dd>
    </dl></section>
}
