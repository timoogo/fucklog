import { requireUser } from '@/lib/server/auth'
import db from '@/lib/server/db'
import { changePassword } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { alertNotice, button, form, formControl, formLabel, heading, hint, page, pageTitle, pageTitleDot } from '@/components/ui/account-styles'

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const user = await requireUser(), p = await searchParams
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM dossiers WHERE owner_id=?').get(user.id) as { count: number }
  return <main className={page}><AccountNav user={user} current="/compte"/>
    <h1 className={pageTitle}>MON COMPTE<span className={pageTitleDot}>.</span></h1>
    <dl><dt>Adresse e-mail</dt><dd>{user.email}</dd><dt>Rôle</dt><dd>{user.role === 'admin' ? 'Administrateur' : 'Contributeur'}</dd><dt>Dossiers</dt><dd>{count}</dd></dl>
    <h2 className={heading}>CHANGER DE MOT DE PASSE</h2>
    {p.erreur && <p role="alert" className={alertNotice}>{p.erreur}</p>}
    <p className={hint}>Le changement ferme toutes vos sessions : vous devrez vous reconnecter.</p>
    <form action={changePassword} className={form}><label className={formLabel}>Mot de passe actuel<input className={formControl} name="oldPassword" type="password" autoComplete="current-password" required/></label><label className={formLabel}>Nouveau mot de passe (12 caractères minimum)<input className={formControl} name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={256} required/></label><button className={button}>CHANGER LE MOT DE PASSE</button></form>
  </main>
}
