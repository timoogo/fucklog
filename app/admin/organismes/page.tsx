import Link from 'next/link'
import { requireUser } from '@/lib/server/auth'
import { mergeOrganisationsForm, rejectOrganisationForm, saveOrganisationForm, validateOrganisationForm } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { listOrganisationsForAdmin, organisationStatusLabels, type AdminOrganisation, type OrganisationStatus } from '@/lib/server/organisations'
import { searchXAccounts, xSearchUrl } from '@/lib/server/x-search'
import { TableScroll } from '@/components/ui/table-scroll'
import { alertNotice, button, cell, details, form, formControl, formLabel, heading, hint, inlineForm, link, listItem, notice, page, pageTitle, pageTitleDot, subheading, summary, table } from '@/components/ui/account-styles'

type SearchParams = { erreur?: string; ok?: string; x?: string }

function OrganisationFields({ o, prefix }: { o?: AdminOrganisation; prefix: string }) {
  return <>
    <label className={formLabel}>Nom<input className={formControl} name="name" defaultValue={o?.name} required maxLength={200}/></label>
    <label className={formLabel}>Alias (séparés par des virgules)<input className={formControl} name="aliases" defaultValue={o?.aliases.join(', ')} maxLength={2000} aria-describedby={`${prefix}-alias-aide`}/></label>
    <p id={`${prefix}-alias-aide`} className={hint}>Noms courants, anciens noms, sigles : ils servent à la recherche des contributeurs.</p>
    <label className={formLabel}>Identifiant X<input className={formControl} name="x_handle" defaultValue={o?.x_handle} maxLength={16} autoComplete="off"/></label>
    <label className={formLabel}>Site web<input className={formControl} name="website" type="url" defaultValue={o?.website} maxLength={500} placeholder="https://"/></label>
    <label className={formLabel}>Description<textarea className={formControl} name="description" defaultValue={o?.description} maxLength={1000} rows={2}/></label>
    <label className={formLabel}>Statut<select className={formControl} name="status" defaultValue={o?.status ?? 'validated'}>{(Object.keys(organisationStatusLabels) as OrganisationStatus[]).map(s => <option key={s} value={s}>{organisationStatusLabels[s]}</option>)}</select></label>
  </>
}

/** Catalogue des organismes : création, vérification des propositions, correction, alias, rejet et fusion des doublons. */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const admin = await requireUser(true), p = await searchParams
  const organisations = listOrganisationsForAdmin()
  const xQuery = (p.x ?? '').trim().slice(0, 100)
  const x = xQuery ? await searchXAccounts(xQuery) : null

  return <main className={page}><AccountNav user={admin} current={null}/>
    <p><Link className={link} href="/admin">← ADMINISTRATION</Link></p>
    <h1 className={pageTitle}>ORGANISMES<span className={pageTitleDot}>.</span></h1>
    <p>{organisations.length} organisme{organisations.length > 1 ? 's' : ''}, dont {organisations.filter(o => o.status === 'provisional').length} provisoire{organisations.filter(o => o.status === 'provisional').length > 1 ? 's' : ''} à vérifier.</p>
    {p.erreur && <p role="alert" className={alertNotice}>{p.erreur}</p>}
    {p.ok && <p role="status" className={notice}>{p.ok}</p>}

    <h2 className={heading} id="liste">CATALOGUE</h2>
    {organisations.length === 0 ? <p>Aucun organisme.</p> : <TableScroll label="Organismes, provisoires d’abord"><table className={table}>
      <caption className="sr-only">Organismes, provisoires d’abord</caption>
      <thead><tr><th className={cell} scope="col">Organisme</th><th className={cell} scope="col">Statut</th><th className={cell} scope="col">Dossiers</th><th className={cell} scope="col">Identifiant X</th></tr></thead>
      <tbody>{organisations.map(o => <tr key={o.id}><td className={cell}><a className={link} href={`#organisme-${o.id}`}>{o.name}</a>{o.aliases.length > 0 && <span className={hint}> · {o.aliases.join(', ')}</span>}</td>
        <td className={cell}>{organisationStatusLabels[o.status]}</td><td className={cell}>{o.dossiers}</td><td className={cell}>{o.x_handle ? `@${o.x_handle}` : '—'}</td></tr>)}</tbody>
    </table></TableScroll>}

    <h2 className={heading} id="x">RECHERCHER SUR X</h2>
    <p className={hint}>Pour vérifier une proposition. Un compte trouvé sur X n’est jamais considéré comme officiel sans vérification.</p>
    <form method="get" action="#x" className={form}><label className={formLabel}>Nom ou identifiant<input className={formControl} name="x" type="search" defaultValue={xQuery} maxLength={100}/></label><button className={button}>RECHERCHER SUR X</button></form>
    {x && <div role="status">{x.status === 'ok'
      ? (x.accounts.length === 0 ? <p>Aucun compte trouvé sur X.</p> : <ul>{x.accounts.map(a => <li className={listItem} key={a.handle}><strong>{a.name}</strong> · @{a.handle}{a.verified && ' · certifié par X'}{a.description && <> — {a.description}</>}</li>)}</ul>)
      : <p>La recherche sur X est indisponible{x.reason === 'not_configured' ? ' (aucune clé X_BEARER_TOKEN configurée)' : ''}. <a className={link} href={xSearchUrl(xQuery)} target="_blank" rel="noopener noreferrer">Chercher « {xQuery} » sur x.com (nouvel onglet)</a></p>}</div>}

    <h2 className={heading} id="nouveau">AJOUTER UN ORGANISME</h2>
    <form action={saveOrganisationForm} className={form}><OrganisationFields prefix="nouveau"/><button className={button}>CRÉER L’ORGANISME</button></form>

    <h2 className={heading} id="fiches">FICHES</h2>
    {organisations.map(o => <section key={o.id} id={`organisme-${o.id}`} aria-labelledby={`organisme-${o.id}-titre`} className={notice}>
      <h3 className={subheading} id={`organisme-${o.id}-titre`}>{o.name}</h3>
      <p>{organisationStatusLabels[o.status]} · {o.dossiers} dossier{o.dossiers > 1 ? 's' : ''}{o.x_handle && <> · @{o.x_handle}</>}{o.website && <> · <a className={link} href={o.website} target="_blank" rel="noopener noreferrer nofollow">site web (nouvel onglet)</a></>}</p>
      {o.description && <p>{o.description}</p>}
      <div>
        {o.status !== 'validated' && <form action={validateOrganisationForm} className={inlineForm}><input type="hidden" name="id" value={o.id}/><button className={button} aria-label={`Valider ${o.name}`}>VALIDER</button></form>}
        {o.status !== 'rejected' && <form action={rejectOrganisationForm} className={inlineForm}><input type="hidden" name="id" value={o.id}/><button className={button} aria-label={`Rejeter ${o.name}`}>REJETER</button></form>}
      </div>
      {o.status === 'rejected' && o.dossiers > 0 && <p className={hint}>Ses dossiers sont conservés ; leurs contributeurs sont invités à choisir un autre organisme.</p>}
      <details className={details}><summary className={summary}>Corriger {o.name}</summary>
        <form action={saveOrganisationForm} className={form}><input type="hidden" name="id" value={o.id}/><OrganisationFields o={o} prefix={`organisme-${o.id}`}/><button className={button}>ENREGISTRER</button></form>
      </details>
      {organisations.length > 1 && <details className={details}><summary className={summary}>Fusionner {o.name} dans un autre organisme</summary>
        <form action={mergeOrganisationsForm} className={form}><input type="hidden" name="id" value={o.id}/>
          <label className={formLabel}>Organisme conservé<select className={formControl} name="target" required defaultValue="">
            <option value="" disabled>Choisir l’organisme conservé</option>
            {organisations.filter(t => t.id !== o.id).map(t => <option key={t.id} value={t.id}>{t.name} ({organisationStatusLabels[t.status].toLowerCase()})</option>)}
          </select></label>
          <p className={hint}>Les {o.dossiers} dossier{o.dossiers > 1 ? 's' : ''} de « {o.name} » rejoindront l’organisme conservé ; son nom en deviendra un alias, puis la fiche sera supprimée.</p>
          <button className={button}>FUSIONNER</button></form>
      </details>}
    </section>)}
  </main>
}
