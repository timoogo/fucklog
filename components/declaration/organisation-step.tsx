'use client'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { BadgeCheck, ExternalLink, Search } from 'lucide-react'
import { createProvisionalOrganisation, findOrganisations, searchOnX, type OrganisationOption } from '@/app/declaration-actions'
import type { XAccount } from '@/lib/server/x-search'
import { Banner } from '@/components/ui/banner'
import { fieldId } from './field'
import { cn } from '@/lib/utils'
import { button, buttonSecondary, control, errorText, field, fieldLabel, focusRing, focusableHeading, hint, kicker, link, requirement, subheading } from './styles'

const option = 'm-0 border-2 border-muted px-[.9rem] py-[.7rem]'
// Every button of an option list, including « Utiliser ce compte », takes the option layout.
const optionButton = `${option} grid w-full grid-cols-[1fr_auto] gap-x-4 gap-y-[.1rem] bg-white text-left text-foreground hover:border-foreground`
const optionDetail = 'col-start-1 text-[.88rem] font-medium text-muted-foreground'

type XState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'ok'; accounts: XAccount[] } | { kind: 'unavailable'; fallbackUrl: string }
const statusLabels = { validated: 'Organisme vérifié', provisional: 'Organisme provisoire, en attente de vérification', rejected: 'Organisme rejeté par la modération' } as const

/**
 * Étape 1 : choisir l'organisme dans le catalogue (nom, alias, identifiant X) ou, s'il est inconnu,
 * en proposer un provisoire, éventuellement à l'aide d'une recherche sur X. X n'est jamais requis pour continuer.
 */
export function OrganisationStep({ organisation, unlistedName, onSelect, error, notify }: { organisation: OrganisationOption | null; /** Name already on the dossier but missing from the catalogue. */ unlistedName: string; onSelect: (o: OrganisationOption) => void; error?: string; notify: (message: string) => void }) {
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
  return <div>
    {organisation && <div className="mb-5 grid justify-items-start gap-2 border-2 border-foreground p-4">
      <span className={kicker}>ORGANISME CONCERNÉ</span>
      <h3 ref={selectedHeading} tabIndex={-1} className={cn('m-0 text-[1.5rem] font-extrabold', focusableHeading)}>{organisation.name}</h3>
      <p className={cn('m-0 font-bold', organisation.status === 'provisional' && 'text-muted-foreground', organisation.status === 'rejected' && 'text-primary')}>{statusLabels[organisation.status]}{organisation.x_handle && <> · @{organisation.x_handle}</>}</p>
      {organisation.aliases.length > 0 && <p className={hint}>Aussi appelé : {organisation.aliases.join(', ')}</p>}
      {organisation.status === 'rejected' && <Banner tone="error" title="Cet organisme a été rejeté par l’administration.">Choisissez ou proposez un autre organisme : votre dossier est conservé.</Banner>}
      {!changing && <button type="button" className={buttonSecondary} onClick={() => { focusTarget.current = 'search'; setChanging(true) }}>Changer d’organisme</button>}
    </div>}

    {!organisation && unlistedName && <p className={hint}>Nom actuel, hors catalogue : « {unlistedName} ». Il est conservé tant que vous ne choisissez pas un organisme.</p>}
    {changing && <div>
      <div className={field}>
        <label htmlFor={searchId} className={fieldLabel}>{organisation ? 'Rechercher un autre organisme' : 'Rechercher l’organisme concerné'} <span className={requirement}>(obligatoire)</span></label>
        <p id={`${searchId}-aide`} className={hint}>Nom, nom courant ou identifiant X (par exemple @service_client).</p>
        <div className="relative"><Search size={18} aria-hidden="true" className="absolute top-1/2 left-[.7rem] -translate-y-1/2"/><input ref={searchInput} className={cn(control, 'pl-[2.4rem]')} id={searchId} type="search" value={query} onChange={e => search(e.target.value)} autoComplete="off" aria-describedby={[`${searchId}-aide`, error ? `${searchId}-erreur` : ''].filter(Boolean).join(' ')} aria-invalid={error ? true : undefined}/></div>
        {error && <p id={`${searchId}-erreur`} className={errorText}>{error}</p>}
      </div>
      <p role="status" className="my-2 min-h-[1.2em] text-[.9rem] text-muted-foreground">{results === null ? '' : results.length === 0 ? 'Aucun organisme connu ne correspond.' : `${results.length} organisme${results.length > 1 ? 's' : ''} trouvé${results.length > 1 ? 's' : ''}.`}</p>
      {results && results.length > 0 && <ul className="mb-4 grid gap-[.4rem]" aria-label="Organismes trouvés">{results.map(o => <li key={o.id} className="m-0"><button type="button" className={cn(optionButton, 'cursor-pointer font-bold disabled:cursor-not-allowed disabled:opacity-60', focusRing)} onClick={() => choose(o)}>
        <strong>{o.name}</strong><span className={optionDetail}>{o.status === 'validated' ? 'Vérifié' : 'Provisoire'}{o.x_handle && ` · @${o.x_handle}`}{o.aliases.length > 0 && ` · ${o.aliases.slice(0, 3).join(', ')}`}</span><span className="col-start-2 row-[1/span_2] self-center text-[.88rem] font-extrabold text-foreground">Choisir</span>
      </button></li>)}</ul>}

      {results !== null && <section className="mt-4 grid justify-items-start gap-3 border-t-2 border-foreground pt-2 *:max-w-full" aria-labelledby={`${id}-inconnu`}>
        <h3 id={`${id}-inconnu`} className={subheading}>Organisme introuvable ?</h3>
        <p>Vérifiez son compte sur X si vous le souhaitez, puis créez-le : il sera provisoire jusqu’à sa vérification, et vous pouvez continuer votre déclaration tout de suite.</p>
        <button type="button" className={buttonSecondary} onClick={lookOnX} disabled={xState.kind === 'loading'}>{xState.kind === 'loading' ? 'Recherche sur X…' : `Rechercher « ${query.trim()} » sur X`}</button>
        <div role="status" className="*:m-0">
          {xState.kind === 'ok' && (xState.accounts.length === 0 ? <p>Aucun compte trouvé sur X. Vous pouvez créer l’organisme sans identifiant X.</p> : <p>{xState.accounts.length} compte{xState.accounts.length > 1 ? 's' : ''} trouvé{xState.accounts.length > 1 ? 's' : ''} sur X. Aucun n’est considéré comme officiel.</p>)}
        </div>
        {xState.kind === 'unavailable' && <Banner tone="info" title="La recherche sur X est indisponible pour le moment.">
          <p>Vous pouvez continuer sans X, ou chercher vous-même et recopier l’identifiant ci-dessous.</p>
          <p><a className={link} href={xState.fallbackUrl} target="_blank" rel="noopener noreferrer">Chercher sur x.com (nouvel onglet) <ExternalLink size={14} aria-hidden="true"/></a></p>
        </Banner>}
        {xState.kind === 'ok' && xState.accounts.length > 0 && <ul className="mb-4 grid gap-[.4rem]" aria-label="Comptes trouvés sur X, non vérifiés">{xState.accounts.map(a => <li key={a.handle} className={cn(option, 'flex flex-wrap justify-between gap-2')}>
          <div><strong>{a.name}</strong> <span>@{a.handle}{a.verified && <> · <BadgeCheck size={14} aria-hidden="true"/> certifié par X</>}</span>{a.description && <p className="mt-1 mb-0 text-[.88rem] text-muted-foreground">{a.description}</p>}</div>
          <button type="button" className={cn(buttonSecondary, optionButton)} onClick={() => pickAccount(a)} aria-label={`Utiliser le compte @${a.handle} pour la proposition`}>Utiliser ce compte</button>
        </li>)}</ul>}

        <form className="grid w-full gap-4 border-2 border-dashed border-foreground p-4" onSubmit={propose}>
          <div className={field}><label htmlFor={`${id}-nom`} className={fieldLabel}>Nom de l’organisme <span className={requirement}>(obligatoire)</span></label>
            <input ref={proposalInput} className={control} id={`${id}-nom`} value={proposal.name} onChange={e => setProposal(p => ({ ...p, name: e.target.value }))} maxLength={200} required/></div>
          <div className={field}><label htmlFor={`${id}-x`} className={fieldLabel}>Identifiant X <span className={requirement}>(facultatif)</span></label>
            <p id={`${id}-x-aide`} className={hint}>Sans garantie que ce compte soit officiel : l’administration le vérifiera.</p>
            <input className={control} id={`${id}-x`} value={proposal.xHandle} onChange={e => setProposal(p => ({ ...p, xHandle: e.target.value }))} maxLength={16} aria-describedby={`${id}-x-aide`} autoComplete="off"/></div>
          {proposalError && <p role="alert" className={errorText}>{proposalError}</p>}
          <button type="submit" className={cn(button, 'justify-self-start')} disabled={busy || !proposal.name.trim()}>{busy ? 'Création…' : 'Créer un organisme provisoire et continuer'}</button>
        </form>
      </section>}
    </div>}
  </div>
}
