import Link from 'next/link'
import { redirect } from 'next/navigation'
import { register } from '@/app/actions'
import { currentUser } from '@/lib/server/auth'

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (await currentUser()) redirect('/mes-dossiers')
  const p = await searchParams
  return <main className="local-wrap"><Link href="/">← OBSERVATOIRE</Link><h1>CRÉER UN COMPTE<span>.</span></h1>
    <p>Environnement local : utilisez uniquement des données de test, jamais une adresse ou un mot de passe réels.</p>
    {p.erreur && <p role="alert" className="local-notice">{p.erreur}</p>}
    <form action={register} className="local-form"><label>Adresse e-mail<input name="email" type="email" autoComplete="email" maxLength={254} required/></label><label>Mot de passe (12 caractères minimum)<input name="password" type="password" minLength={12} maxLength={256} autoComplete="new-password" required/></label><button>CRÉER MON COMPTE</button></form>
    <Link href="/connexion">Déjà inscrit ? Se connecter ↗</Link></main>
}
