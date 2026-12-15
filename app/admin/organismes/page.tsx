import Link from 'next/link'
import { requireUser } from '@/lib/server/auth'
import { mergeOrganisationsForm, rejectOrganisationForm, saveOrganisationForm, validateOrganisationForm } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { listOrganisationsForAdmin, organisationStatusLabels, type AdminOrganisation, type OrganisationStatus } from '@/lib/server/organisations'
import { searchXAccounts, xSearchUrl } from '@/lib/server/x-search'
import { TableScroll } from '@/components/ui/table-scroll'

type SearchParams = { erreur?: string; ok?: string; x?: string }

function OrganisationFields({ o, prefix }: { o?: AdminOrganisation; prefix: string }) {
  return <>
    <label>Nom<input name="name" defaultValue={o?.name} required maxLength={200}/></label>
    <label>Alias (séparés par des virgules)<input name="aliases" defaultValue={o?.aliases.join(', ')} maxLength={2000} aria-describedby={`${prefix}-alias-aide`}/></label>
    <p id={`${prefix}-alias-aide`} className="local-hint">Noms courants, anciens noms, sigles : ils servent à la recherche des contributeurs.</p>
    <label>Identifiant X<input name="x_handle" defaultValue={o?.x_handle} maxLength={16} autoComplete="off"/></label>
    <label>Site web<input name="website" type="url" defaultValue={o?.website} maxLength={500} placeholder="https://"/></label>
    <label>Description<textarea name="description" defaultValue={o?.description} maxLength={1000} rows={2}/></label>
    <label>Statut<select name="status" defaultValue={o?.status ?? 'validated'}>{(Object.keys(organisationStatusLabels) as OrganisationStatus[]).map(s => <option key={s} value={s}>{organisationStatusLabels[s]}</option>)}</select></label>
  </>
}

/** Catalogue des organismes : création, vérification des propositions, correction, alias, rejet et fusion des doublons. */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const admin = await requireUser(true), p = await searchParams
  const organisations = listOrganisationsForAdmin()
  const xQuery = (p.x ?? '').trim().slice(0, 100)
  const x = xQuery ? await searchXAccounts(xQuery) : null

  return <main className="local-wrap"><AccountNav user={admin} current={null}/>
    <p><Link href="/admin">← ADMINISTRATION</Link></p>
    <h1>ORGANISMES<span>.</span></h1>
    <p>{organisations.length} organisme{organisations.length > 1 ? 's' : ''}, dont {organisations.filter(o => o.status === 'provisional').length} provisoire{organisations.filter(o => o.status === 'provisional').length > 1 ? 's' : ''} à vérifier.</p>
    {p.erreur && <p role="alert" className="local-notice">{p.erreur}</p>}
    {p.ok && <p role="status" className="local-notice">{p.ok}</p>}

    <h2 id="liste">CATALOGUE</h2>
    {organisations.length === 0 ? <p>Aucun organisme.</p> : <TableScroll label="Organismes, provisoires d’abord"><table className="local-table">
      <caption className="sr-only">Organismes, provisoires d’abord</caption>
      <thead><tr><th scope="col">Organisme</th><th scope="col">Statut</th><th scope="col">Dossiers</th><th scope="col">Identifiant X</th></tr></thead>
      <tbody>{organisations.map(o => <tr key={o.id}><td><a href={`#organisme-${o.id}`}>{o.name}</a>{o.aliases.length > 0 && <span className="local-hint"> · {o.aliases.join(', ')}</span>}</td>
        <td>{organisationStatusLabels[o.status]}</td><td>{o.dossiers}</td><td>{o.x_handle ? `@${o.x_handle}` : '—'}</td></tr>)}</tbody>
    </table></TableScroll>}

    <h2 id="x">RECHERCHER SUR X</h2>
    <p className="local-hint">Pour vérifier une proposition. Un compte trouvé sur X n’est jamais considéré comme officiel sans vérification.</p>
    <form method="get" action="#x" className="local-form"><label>Nom ou identifiant<input name="x" type="search" defaultValue={xQuery} maxLength={100}/></label><button>RECHERCHER SUR X</button></form>
    {x && <div role="status">{x.status === 'ok'
      ? (x.accounts.length === 0 ? <p>Aucun compte trouvé sur X.</p> : <ul>{x.accounts.map(a => <li key={a.handle}><strong>{a.name}</strong> · @{a.handle}{a.verified && ' · certifié par X'}{a.description && <> — {a.description}</>}</li>)}</ul>)
      : <p>La recherche sur X est indisponible{x.reason === 'not_configured' ? ' (aucune clé X_BEARER_TOKEN configurée)' : ''}. <a href={xSearchUrl(xQuery)} target="_blank" rel="noopener noreferrer">Chercher « {xQuery} » sur x.com (nouvel onglet)</a></p>}</div>}

    <h2 id="nouveau">AJOUTER UN ORGANISME</h2>
    <form action={saveOrganisationForm} className="local-form"><OrganisationFields prefix="nouveau"/><button>CRÉER L’ORGANISME</button></form>

    <h2 id="fiches">FICHES</h2>
    {organisations.map(o => <section key={o.id} id={`organisme-${o.id}`} aria-labelledby={`organisme-${o.id}-titre`} className="local-notice">
      <h3 id={`organisme-${o.id}-titre`}>{o.name}</h3>
      <p>{organisationStatusLabels[o.status]} · {o.dossiers} dossier{o.dossiers > 1 ? 's' : ''}{o.x_handle && <> · @{o.x_handle}</>}{o.website && <> · <a href={o.website} target="_blank" rel="noopener noreferrer nofollow">site web (nouvel onglet)</a></>}</p>
      {o.description && <p>{o.description}</p>}
      <div>
        {o.status !== 'validated' && <form action={validateOrganisationForm} className="local-inline"><input type="hidden" name="id" value={o.id}/><button aria-label={`Valider ${o.name}`}>VALIDER</button></form>}
        {o.status !== 'rejected' && <form action={rejectOrganisationForm} className="local-inline"><input type="hidden" name="id" value={o.id}/><button aria-label={`Rejeter ${o.name}`}>REJETER</button></form>}
      </div>
      {o.status === 'rejected' && o.dossiers > 0 && <p className="local-hint">Ses dossiers sont conservés ; leurs contributeurs sont invités à choisir un autre organisme.</p>}
      <details><summary>Corriger {o.name}</summary>
        <form action={saveOrganisationForm} className="local-form"><input type="hidden" name="id" value={o.id}/><OrganisationFields o={o} prefix={`organisme-${o.id}`}/><button>ENREGISTRER</button></form>
      </details>
      {organisations.length > 1 && <details><summary>Fusionner {o.name} dans un autre organisme</summary>
        <form action={mergeOrganisationsForm} className="local-form"><input type="hidden" name="id" value={o.id}/>
          <label>Organisme conservé<select name="target" required defaultValue="">
            <option value="" disabled>Choisir l’organisme conservé</option>
            {organisations.filter(t => t.id !== o.id).map(t => <option key={t.id} value={t.id}>{t.name} ({organisationStatusLabels[t.status].toLowerCase()})</option>)}
          </select></label>
          <p className="local-hint">Les {o.dossiers} dossier{o.dossiers > 1 ? 's' : ''} de « {o.name} » rejoindront l’organisme conservé ; son nom en deviendra un alias, puis la fiche sera supprimée.</p>
          <button>FUSIONNER</button></form>
      </details>}
    </section>)}
  </main>
}
