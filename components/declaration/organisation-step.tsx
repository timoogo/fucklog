'use client'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { BadgeCheck, ExternalLink, Search } from 'lucide-react'
import { createProvisionalOrganisation, findOrganisations, searchOnX, type OrganisationOption } from '@/app/declaration-actions'
import type { XAccount } from '@/lib/server/x-search'
import { Banner } from '@/components/ui/banner'
import { fieldId } from './field'

type XState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'ok'; accounts: XAccount[] } | { kind: 'unavailable'; fallbackUrl: string }
const statusLabels = { validated: 'Organisme vérifié', provisional: 'Organisme provisoire, en attente de vérification', rejected: 'Organisme rejeté par la modération' } as const

/**
 * Étape 1 : choisir l'organisme dans le catalogue (nom, alias, identifiant X) ou, s'il est inconnu,
 * en proposer un provisoire, éventuellement à l'aide d'une recherche sur X. X n'est jamais requis pour continuer.
 */
export function OrganisationStep({ organisation, onSelect, error, notify }: { organisation: OrganisationOption | null; onSelect: (o: OrganisationOption) => void; error?: string; notify: (message: string) => void }) {
  const [changing, setChanging] = useState(organisation === null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<OrganisationOption[] | null>(null)
  const [xState, setXState] = useState<XState>({ kind: 'idle' })
  const [proposal, setProposal] = useState({ name: '', xHandle: '' })
  const [proposalError, setProposalError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0), timer = useRef<number | undefined>(undefined)
  const selectedHeading = useRef<HTMLHeadingElement>(null), searchInput = useRef<HTMLInputElement>(null), proposalInput = useRef<HTMLInputElement>(null)
  const focusTarget = useRef<'selected' | 'search' | null>(null)
  const id = useId()

  useEffect(() => {
    // Focus moves with the view: the chosen organisation after a selection, the search field when changing.
    if (focusTarget.current === 'selected') selectedHeading.current?.focus()
    if (focusTarget.current === 'search') searchInput.current?.focus()
    focusTarget.current = null
  }, [changing])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function search(value: string) {
    setQuery(value)
    setXState({ kind: 'idle' })
    setProposal(p => ({ ...p, name: value.trim() }))
    window.clearTimeout(timer.current)
    if (value.trim().length < 2) { setResults(null); return }
    const current = ++request.current
    timer.current = window.setTimeout(async () => {
      const found = await findOrganisations(value).catch(() => null)
      if (current === request.current) setResults(found ?? [])
    }, 250)
  }
  function choose(option: OrganisationOption) {
    onSelect(option)
    focusTarget.current = 'selected'
    setChanging(false)
    setQuery(''); setResults(null); setXState({ kind: 'idle' })
  }
  async function lookOnX() {
    setXState({ kind: 'loading' })
    const result = await searchOnX(query).catch(() => null)
    setXState(result?.status === 'ok' ? { kind: 'ok', accounts: result.accounts } : { kind: 'unavailable', fallbackUrl: result?.fallbackUrl ?? 'https://x.com/search' })
  }
  function pickAccount(account: XAccount) {
    setProposal(p => ({ name: p.name || account.name, xHandle: account.handle }))
    proposalInput.current?.focus()
  }
  async function propose(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setProposalError('')
    const result = await createProvisionalOrganisation(proposal.name, proposal.xHandle).catch(() => null)
    setBusy(false)
    if (!result) { setProposalError('Le serveur ne répond pas. Réessayez.'); return }
    if (!result.ok) { setProposalError(result.message); return }
    choose(result.organisation)
    notify(result.created ? `Organisme provisoire « ${result.organisation.name} » créé : vous pouvez continuer, l’administration le vérifiera.` : `« ${result.organisation.name} » existait déjà : il a été sélectionné.`)
  }

  const searchId = fieldId('organisation_id')
  return <div className="decl-organisation">
    {organisation && <div className="decl-selected">
      <span className="decl-kicker">ORGANISME CONCERNÉ</span>
      <h3 ref={selectedHeading} tabIndex={-1}>{organisation.name}</h3>
      <p className={`decl-org-status decl-org-${organisation.status}`}>{statusLabels[organisation.status]}{organisation.x_handle && <> · @{organisation.x_handle}</>}</p>
      {organisation.aliases.length > 0 && <p className="decl-hint">Aussi appelé : {organisation.aliases.join(', ')}</p>}
      {organisation.status === 'rejected' && <Banner tone="error" title="Cet organisme a été rejeté par l’administration.">Choisissez ou proposez un autre organisme : votre dossier est conservé.</Banner>}
      {!changing && <button type="button" className="decl-button-secondary" onClick={() => { focusTarget.current = 'search'; setChanging(true) }}>Changer d’organisme</button>}
    </div>}

    {changing && <div className="decl-org-search">
      <div className={error ? 'decl-field decl-field-invalid' : 'decl-field'}>
        <label htmlFor={searchId}>{organisation ? 'Rechercher un autre organisme' : 'Rechercher l’organisme concerné'} <span className="decl-required">(obligatoire)</span></label>
        <p id={`${searchId}-aide`} className="decl-hint">Nom, nom courant ou identifiant X (par exemple @service_client).</p>
        <div className="decl-search-input"><Search size={18} aria-hidden="true"/><input ref={searchInput} id={searchId} type="search" value={query} onChange={e => search(e.target.value)} autoComplete="off" aria-describedby={[`${searchId}-aide`, error ? `${searchId}-erreur` : ''].filter(Boolean).join(' ')} aria-invalid={error ? true : undefined}/></div>
        {error && <p id={`${searchId}-erreur`} className="decl-error">{error}</p>}
      </div>
      <p role="status" className="decl-results-count">{results === null ? '' : results.length === 0 ? 'Aucun organisme connu ne correspond.' : `${results.length} organisme${results.length > 1 ? 's' : ''} trouvé${results.length > 1 ? 's' : ''}.`}</p>
      {results && results.length > 0 && <ul className="decl-options" aria-label="Organismes trouvés">{results.map(o => <li key={o.id}><button type="button" onClick={() => choose(o)}>
        <strong>{o.name}</strong><span>{o.status === 'validated' ? 'Vérifié' : 'Provisoire'}{o.x_handle && ` · @${o.x_handle}`}{o.aliases.length > 0 && ` · ${o.aliases.slice(0, 3).join(', ')}`}</span><span className="decl-option-action">Choisir</span>
      </button></li>)}</ul>}

      {results !== null && <section className="decl-unknown" aria-labelledby={`${id}-inconnu`}>
        <h3 id={`${id}-inconnu`}>Organisme introuvable ?</h3>
        <p>Vérifiez son compte sur X si vous le souhaitez, puis créez-le : il sera provisoire jusqu’à sa vérification, et vous pouvez continuer votre déclaration tout de suite.</p>
        <button type="button" className="decl-button-secondary" onClick={lookOnX} disabled={xState.kind === 'loading'}>{xState.kind === 'loading' ? 'Recherche sur X…' : `Rechercher « ${query.trim()} » sur X`}</button>
        <div role="status" className="decl-x-status">
          {xState.kind === 'ok' && (xState.accounts.length === 0 ? <p>Aucun compte trouvé sur X. Vous pouvez créer l’organisme sans identifiant X.</p> : <p>{xState.accounts.length} compte{xState.accounts.length > 1 ? 's' : ''} trouvé{xState.accounts.length > 1 ? 's' : ''} sur X. Aucun n’est considéré comme officiel.</p>)}
        </div>
        {xState.kind === 'unavailable' && <Banner tone="info" title="La recherche sur X est indisponible pour le moment.">
          <p>Vous pouvez continuer sans X, ou chercher vous-même et recopier l’identifiant ci-dessous.</p>
          <p><a href={xState.fallbackUrl} target="_blank" rel="noopener noreferrer">Chercher sur x.com (nouvel onglet) <ExternalLink size={14} aria-hidden="true"/></a></p>
        </Banner>}
        {xState.kind === 'ok' && xState.accounts.length > 0 && <ul className="decl-options decl-x-results" aria-label="Comptes trouvés sur X, non vérifiés">{xState.accounts.map(a => <li key={a.handle}>
          <div><strong>{a.name}</strong> <span>@{a.handle}{a.verified && <> · <BadgeCheck size={14} aria-hidden="true"/> certifié par X</>}</span>{a.description && <p>{a.description}</p>}</div>
          <button type="button" className="decl-button-secondary" onClick={() => pickAccount(a)} aria-label={`Utiliser le compte @${a.handle} pour la proposition`}>Utiliser ce compte</button>
        </li>)}</ul>}

        <form className="decl-proposal" onSubmit={propose}>
          <div className="decl-field"><label htmlFor={`${id}-nom`}>Nom de l’organisme <span className="decl-required">(obligatoire)</span></label>
            <input ref={proposalInput} id={`${id}-nom`} value={proposal.name} onChange={e => setProposal(p => ({ ...p, name: e.target.value }))} maxLength={200} required/></div>
          <div className="decl-field"><label htmlFor={`${id}-x`}>Identifiant X <span className="decl-optional">(facultatif)</span></label>
            <p id={`${id}-x-aide`} className="decl-hint">Sans garantie que ce compte soit officiel : l’administration le vérifiera.</p>
            <input id={`${id}-x`} value={proposal.xHandle} onChange={e => setProposal(p => ({ ...p, xHandle: e.target.value }))} maxLength={16} aria-describedby={`${id}-x-aide`} autoComplete="off"/></div>
          {proposalError && <p role="alert" className="decl-error">{proposalError}</p>}
          <button type="submit" className="decl-button" disabled={busy || !proposal.name.trim()}>{busy ? 'Création…' : 'Créer un organisme provisoire et continuer'}</button>
        </form>
      </section>}
    </div>}
  </div>
}
