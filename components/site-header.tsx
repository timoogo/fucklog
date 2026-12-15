import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'

export function SiteHeader() {
  return <header className="site-header"><div className="header-inner"><Link href="/" className="wordmark" aria-label="FuckLog, accueil">FUCKLOG<span>.</span></Link><nav className="main-nav" aria-label="Navigation principale"><Link href="/dossiers">DOSSIERS</Link><Link href="/data">DATA</Link><Link href="/map">CARTE</Link></nav><Link className="header-cta" href="/mes-dossiers">CONTRIBUER <ArrowUpRight size={18}/></Link></div></header>
}
