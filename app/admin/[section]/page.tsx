import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LockKeyhole, ArrowLeft } from 'lucide-react'
import { SiteHeader, SiteFooter } from '@/components/site-header'

export default async function AdminPage({params}: {params: Promise<{section: string}>}) {
 const {section} = await params; if (!['complaints','broadcast'].includes(section)) notFound()
 return <div id="top"><SiteHeader/><main className="admin-gate"><LockKeyhole size={30}/><div className="section-kicker">{'// PAS ENCORE OUVERT'}</div><h1>ON NE BRICOLE<br/>PAS LA SÉCURITÉ<span>.</span></h1><p>L’espace contributeurs est réservé aux personnes invitées. Il restera fermé tant que l’authentification sécurisée ne sera pas configurée.</p><Link href="/" className="text-link"><ArrowLeft size={16}/> RETOUR AUX DOSSIERS</Link></main><SiteFooter/></div>
}
