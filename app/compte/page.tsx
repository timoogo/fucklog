import { requireUser } from '@/lib/server/auth'
import db from '@/lib/server/db'
import { changePassword } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const user = await requireUser(), p = await searchParams
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM dossiers WHERE owner_id=?').get(user.id) as { count: number }
  return <main className="local-wrap"><AccountNav user={user} current="/compte"/>
    <h1>MON COMPTE<span>.</span></h1>
    <dl><dt>Adresse e-mail</dt><dd>{user.email}</dd><dt>Rôle</dt><dd>{user.role === 'admin' ? 'Administrateur' : 'Contributeur'}</dd><dt>Dossiers</dt><dd>{count}</dd></dl>
    <h2>CHANGER DE MOT DE PASSE</h2>
    {p.erreur && <p role="alert" className="local-notice">{p.erreur}</p>}
    <p className="local-hint">Le changement ferme toutes vos sessions : vous devrez vous reconnecter.</p>
    <form action={changePassword} className="local-form"><label>Mot de passe actuel<input name="oldPassword" type="password" autoComplete="current-password" required/></label><label>Nouveau mot de passe (12 caractères minimum)<input name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={256} required/></label><button>CHANGER LE MOT DE PASSE</button></form>
  </main>
}
