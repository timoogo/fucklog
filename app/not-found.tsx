import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { SiteFooter, SiteHeader } from '@/components/site-header'

export default function NotFound() {
  return <div id="top"><SiteHeader/><main className="admin-gate"><div className="error-code">{'// ERREUR 404'}</div><h1>RIEN À SIGNALER<br/>PAR ICI<span>.</span></h1><p>Cette page est introuvable. Pour une fois, l’absence de dossier est une bonne nouvelle.</p><Link href="/" className="text-link"><ArrowLeft size={16}/> RETOUR À L’ACCUEIL</Link></main><SiteFooter/></div>
}
