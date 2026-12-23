import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { errorCode, errorPage, errorText, errorTitle, textLink } from '@/components/ui/styles'

export default function NotFound() {
  return <div><SiteHeader/><main className={errorPage}><div className={errorCode}>{'// ERREUR 404'}</div><h1 className={errorTitle}>RIEN À SIGNALER<br/>PAR ICI<span className="text-primary">.</span></h1><p className={errorText}>Cette page est introuvable. Pour une fois, l’absence de dossier est une bonne nouvelle.</p><Link href="/" className={textLink}><ArrowLeft size={16}/> RETOUR À L’ACCUEIL</Link></main></div>
}
