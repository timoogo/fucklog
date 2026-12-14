import Link from 'next/link'
import { redirect } from 'next/navigation'
import { login } from '@/app/actions'
import { currentUser } from '@/lib/server/auth'

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; inscription?: string; motdepasse?: string }> }) {
  if (await currentUser()) redirect('/mes-dossiers')
  const p = await searchParams
  return <main className="local-wrap"><Link href="/">← OBSERVATOIRE</Link><h1>CONNEXION<span>.</span></h1>
    {p.erreur && <p role="alert" className="local-notice">{p.erreur}</p>}
    {p.inscription && <p role="status" className="local-notice">Compte créé. Connectez-vous.</p>}
    {p.motdepasse && <p role="status" className="local-notice">Mot de passe modifié. Reconnectez-vous.</p>}
    <form action={login} className="local-form"><label>Adresse e-mail<input name="email" type="email" autoComplete="email" required/></label><label>Mot de passe<input name="password" type="password" autoComplete="current-password" required/></label><button>SE CONNECTER</button></form>
    <Link href="/inscription">Créer un compte ↗</Link></main>
}
