import Link from 'next/link'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Search } from 'lucide-react'
import type { Dossier } from '@/lib/demo-data'

type Direction = 'journal' | 'archives' | 'mur'
type Filters = { q: string; categorie: string; organisation: string }
type HomeProps = { dossiers: Dossier[]; allDossiers: Dossier[]; categories: string[]; direction: Direction; filters: Filters }

const directions: { value: Direction; label: string }[] = [
  { value: 'journal', label: 'Le journal' },
  { value: 'archives', label: 'Les archives' },
  { value: 'mur', label: 'Le mur' },
]

function directionUrl(direction: Direction, filters: Filters) {
  const params = new URLSearchParams()
  if (direction !== 'journal') params.set('vue', direction)
  if (filters.q) params.set('q', filters.q)
  if (filters.categorie) params.set('categorie', filters.categorie)
  if (filters.organisation) params.set('organisation', filters.organisation)
  const query = params.toString()
  return `/${query ? `?${query}` : ''}#dossiers`
}

function CaseMeta({ dossier }: { dossier: Dossier }) {
  return <div className="case-meta"><Link href={`/organisations/${dossier.organisationSlug}`}>{dossier.organisation}</Link><span>{dossier.category}</span><span>{dossier.date}</span></div>
}

function CaseCounts({ dossier }: { dossier: Dossier }) {
  return <div className="case-counts"><span>{dossier.supports} soutiens fictifs</span><span>{dossier.fucks} expériences similaires fictives</span></div>
}

function Journal({ dossiers }: { dossiers: Dossier[] }) {
  const [lead, ...rest] = dossiers
  if (!lead) return null
  return <div className="journal-layout">
    <article className="journal-lead"><div className="case-eyebrow"><span>À LA UNE / TÉMOIGNAGE</span><span>{lead.status}</span></div><CaseMeta dossier={lead}/><Link className="case-link" href={`/dossiers/${lead.slug}`}><h2>{lead.title}<span> ↗</span></h2></Link><p>{lead.excerpt}</p><div className="journal-lead-bottom"><CaseCounts dossier={lead}/><Link href={`/dossiers/${lead.slug}`}>LIRE LE DOSSIER <ArrowRight size={17}/></Link></div></article>
    <aside className="journal-side"><div className="column-title"><span>LA SUITE DES FAITS</span><span>↓</span></div>{rest.map((dossier, index) => <article className="journal-brief" key={dossier.slug}><span className="brief-number">{String(index + 2).padStart(2, '0')}</span><div><span className="brief-org">{dossier.organisation} / {dossier.category}</span><Link href={`/dossiers/${dossier.slug}`}><h3>{dossier.title} <span>↗</span></h3></Link><p>{dossier.excerpt}</p><span className="brief-status">{dossier.status} · {dossier.date}</span></div></article>)}</aside>
  </div>
}

function Archives({ dossiers }: { dossiers: Dossier[] }) {
  return <div className="archive-layout"><aside className="archive-index"><span className="archive-stamp">ARCHIVES<br/>OUVERTES</span><p>RÉPERTOIRE<br/>DES SIGNALEMENTS</p><div className="archive-index-rule"/><p>Consultation publique<br/>Classement par dossier</p><p className="archive-note">Les témoignages présentés ici sont des exemples fictifs, pas des faits établis.</p></aside><div className="archive-files">{dossiers.map((dossier, index) => <article className="archive-file" key={dossier.slug}><div className="file-id"><span>PIÈCE</span><strong>{String(index + 1).padStart(2, '0')}</strong><span>EXEMPLE FICTIF</span></div><div className="file-content"><div className="file-top"><span>{dossier.category} / {dossier.location}</span><span>{dossier.status}</span></div><Link href={`/dossiers/${dossier.slug}`}><h2>{dossier.title} <ArrowUpRight size={22}/></h2></Link><p>{dossier.excerpt}</p><CaseMeta dossier={dossier}/><CaseCounts dossier={dossier}/></div></article>)}</div></div>
}

function Wall({ dossiers }: { dossiers: Dossier[] }) {
  return <div className="wall-layout"><div className="wall-intro"><span>PAROLES AFFICHÉES / EXEMPLES FICTIFS</span><strong>ÇA MÉRITE<br/>D’ÊTRE LU.</strong><ArrowDownRight size={42}/></div>{dossiers.map((dossier, index) => <article className={`wall-poster poster-${index % 4}`} key={dossier.slug}><div className="poster-top"><span>{dossier.organisation} / {dossier.category}</span><span>{dossier.status}</span></div><Link href={`/dossiers/${dossier.slug}`}><h2>{dossier.title} <span>↗</span></h2></Link><p>{dossier.excerpt}</p><div className="poster-bottom"><span>{dossier.date} · {dossier.location}</span><Link href={`/dossiers/${dossier.slug}`}>LIRE LE TÉMOIGNAGE ↗</Link></div><CaseCounts dossier={dossier}/></article>)}</div>
}

export function ObservatoryHome({ dossiers, allDossiers, categories, direction, filters }: HomeProps) {
  const hasFilters = Boolean(filters.q || filters.categorie || filters.organisation)
  return <div className={`observatory direction-${direction}`} id="top">
    <header className="observatory-header"><div className="masthead-line"><span>OBSERVATOIRE CITOYEN INDÉPENDANT</span><span>ÉDITION DE DÉMONSTRATION / FRANCE</span></div><div className="masthead-main"><Link className="observatory-wordmark" href="/">FUCKLOG<span>.</span></Link><p>Des témoignages.<br/>Des suites à suivre.</p><nav aria-label="Navigation principale"><a href="#dossiers">LES DOSSIERS</a><a href="#organisations">INDEX</a><a href="#manifesto">À PROPOS</a></nav><Link className="contribute-link" href="/admin/complaints">CONTRIBUER <ArrowUpRight size={16}/></Link></div></header>
    <main><h1 className="sr-only">FuckLog, observatoire citoyen indépendant</h1><section id="dossiers" className="observatory-content"><div className="edition-line"><div><span className="edition-dot"/> CONSULTATION PUBLIQUE <span className="edition-slash">/</span> {direction === 'journal' ? 'LE JOURNAL DES SIGNALEMENTS' : direction === 'archives' ? 'RÉPERTOIRE DES DOSSIERS' : 'LE MUR DES TÉMOIGNAGES'}</div><span>LES FAITS RESTENT.</span></div>
      <div className="demo-banner"><strong>DEMO /</strong> Tous les organismes, témoignages et chiffres présentés sont fictifs.</div>
      <div className="view-bar"><div><span className="view-label">TROIS REGARDS SUR LES MÊMES DOSSIERS</span><nav aria-label="Choisir une direction visuelle">{directions.map(item => <Link key={item.value} href={directionUrl(item.value, filters)} aria-current={direction === item.value ? 'page' : undefined}>{item.label}</Link>)}</nav></div><span className="view-caption">CHOISIR UNE ÉDITION ↗</span></div>
      <form className="observatory-filters" action="/#dossiers"><input type="hidden" name="vue" value={direction}/><label className="obs-search"><Search size={18}/><span className="sr-only">Rechercher un dossier</span><input name="q" defaultValue={filters.q} placeholder="Chercher un dossier, une organisation…"/></label><label><span className="sr-only">Catégorie</span><select name="categorie" defaultValue={filters.categorie}><option value="">Toutes les catégories</option>{categories.map(category => <option key={category}>{category}</option>)}</select></label><label><span className="sr-only">Organisation</span><select name="organisation" defaultValue={filters.organisation}><option value="">Toutes les organisations</option>{allDossiers.map(dossier => <option key={dossier.organisation}>{dossier.organisation}</option>)}</select></label><button type="submit">CHERCHER <ArrowRight size={17}/></button></form>
      <div className="observatory-results"><span>{dossiers.length} DOSSIER{dossiers.length !== 1 ? 'S' : ''} {hasFilters ? 'TROUVÉ' : 'DANS LA DÉMO'}{hasFilters && dossiers.length !== 1 ? 'S' : ''}</span>{hasFilters && <Link href={directionUrl(direction, { q: '', categorie: '', organisation: '' })}>EFFACER LES FILTRES ↗</Link>}</div>
      {dossiers.length === 0 ? <p className="observatory-empty">Aucun dossier fictif ne correspond. Essayez d’autres mots ou retirez un filtre.</p> : direction === 'journal' ? <Journal dossiers={dossiers}/> : direction === 'archives' ? <Archives dossiers={dossiers}/> : <Wall dossiers={dossiers}/>}
    </section>
    <section className="observatory-index" id="organisations"><div><span className="index-label">INDEX / ORGANISATIONS FICTIVES</span><h2>Qui est cité<span> ?</span></h2><p>Retrouver les dossiers par organisation.</p></div><div className="index-list">{allDossiers.map(dossier => <Link href={`/organisations/${dossier.organisationSlug}`} key={dossier.organisationSlug}><span>{dossier.organisation}</span><span>{dossier.category} <ArrowUpRight size={15}/></span></Link>)}</div></section>
    <section className="observatory-about" id="manifesto"><span>NOTE DE LA RÉDACTION / À PROPOS</span><p>Un témoignage reste un témoignage : il ne devient pas un fait vérifié parce qu’il est publié ici. FuckLog est un observatoire citoyen indépendant.</p><a href="#top">REMONTER ↑</a></section></main>
    <footer className="observatory-footer"><span>FUCKLOG. / OBSERVATOIRE CITOYEN INDÉPENDANT</span><span>TOUT EST FICTIF DANS CETTE DÉMONSTRATION.</span></footer>
  </div>
}
