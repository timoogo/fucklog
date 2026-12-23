import Link from 'next/link'
import { redirect } from 'next/navigation'
import { register } from '@/app/actions'
import { currentUser } from '@/lib/server/auth'
import { alertNotice, button, form, formControl, formLabel, link, page, pageTitle, pageTitleDot } from '@/components/ui/account-styles'

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (await currentUser()) redirect('/mes-dossiers')
  const p = await searchParams
  return <main className={page}><Link className={link} href="/">← OBSERVATOIRE</Link><h1 className={pageTitle}>CRÉER UN COMPTE<span className={pageTitleDot}>.</span></h1>
    <p>Environnement local : utilisez uniquement des données de test, jamais une adresse ou un mot de passe réels.</p>
    {p.erreur && <p role="alert" className={alertNotice}>{p.erreur}</p>}
    <form action={register} className={form}><label className={formLabel}>Adresse e-mail<input className={formControl} name="email" type="email" autoComplete="email" maxLength={254} required/></label><label className={formLabel}>Mot de passe (12 caractères minimum)<input className={formControl} name="password" type="password" minLength={12} maxLength={256} autoComplete="new-password" required/></label><button className={button}>CRÉER MON COMPTE</button></form>
    <Link className={link} href="/connexion">Déjà inscrit ? Se connecter ↗</Link></main>
}
