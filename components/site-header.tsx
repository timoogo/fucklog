import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'

export function SiteHeader() {
  return <header className="site-header"><div className="header-inner"><Link href="/" className="wordmark" aria-label="FuckLog, accueil">FUCKLOG<span>.</span></Link><nav className="main-nav" aria-label="Navigation principale"><Link href="/dossiers">DOSSIERS</Link><Link href="/data">DATA</Link><Link href="/map">CARTE</Link></nav><Link className="header-cta" href="/admin/complaints">CONTRIBUER <ArrowUpRight size={18}/></Link></div></header>
}
export function SiteFooter() {
  return <footer className="site-footer"><div className="footer-top"><div><Link href="/" className="wordmark">FUCKLOG<span>.</span></Link><p>ON AURAIT PRÉFÉRÉ NE PAS AVOIR À EXISTER.</p></div><a href="#top">REMONTER ↑</a></div><div className="footer-bottom"><span>© FUCKLOG — OBSERVATOIRE CITOYEN INDÉPENDANT</span><span>TOUT EST FICTIF DANS CETTE DÉMONSTRATION.</span></div></footer>
}
