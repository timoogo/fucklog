import Link from 'next/link'
import { redirect } from 'next/navigation'
import { login } from '@/app/actions'
import { currentUser } from '@/lib/server/auth'
import { alertNotice, button, form, formControl, formLabel, link, notice, page, pageTitle, pageTitleDot } from '@/components/ui/account-styles'

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; inscription?: string; motdepasse?: string }> }) {
  if (await currentUser()) redirect('/mes-dossiers')
  const p = await searchParams
  return <main className={page}><Link className={link} href="/">← OBSERVATOIRE</Link><h1 className={pageTitle}>CONNEXION<span className={pageTitleDot}>.</span></h1>
    {p.erreur && <p role="alert" className={alertNotice}>{p.erreur}</p>}
    {p.inscription && <p role="status" className={notice}>Compte créé. Connectez-vous.</p>}
    {p.motdepasse && <p role="status" className={notice}>Mot de passe modifié. Reconnectez-vous.</p>}
    <form action={login} className={form}><label className={formLabel}>Adresse e-mail<input className={formControl} name="email" type="email" autoComplete="email" required/></label><label className={formLabel}>Mot de passe<input className={formControl} name="password" type="password" autoComplete="current-password" required/></label><button className={button}>SE CONNECTER</button></form>
    <Link className={link} href="/inscription">Créer un compte ↗</Link></main>
}
