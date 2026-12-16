import Link from 'next/link'
import { requireUser } from '@/lib/server/auth'
import db from '@/lib/server/db'
import { newDossier } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { statusLabels, type DossierStatus } from '@/lib/dossiers'
import { TableScroll } from '@/components/ui/table-scroll'
import { button, cell, hint, link, page, pageTitle, pageTitleDot, table } from '@/components/ui/account-styles'

export default async function Page() {
  const user = await requireUser()
  const items = db.prepare('SELECT id,title,organisation,status,moderation_note FROM dossiers WHERE owner_id=? ORDER BY id DESC').all(user.id) as { id: number; title: string; organisation: string; status: DossierStatus; moderation_note: string }[]
  return <main className={page}><AccountNav user={user} current="/mes-dossiers"/>
    <h1 className={pageTitle}>MES DOSSIERS<span className={pageTitleDot}>.</span></h1>
    <p>Utilisez uniquement des données de test. Les pièces et la chronologie détaillée restent privées.</p>
    <form action={newDossier}><button className={button}>CRÉER UN DOSSIER</button></form>
    {items.length === 0 ? <p>Vous n’avez encore aucun dossier.</p> :
      <TableScroll label="Mes dossiers et leur statut"><table className={table}><caption className="sr-only">Mes dossiers et leur statut</caption><thead><tr><th className={cell} scope="col">Dossier</th><th className={cell} scope="col">Organisme</th><th className={cell} scope="col">Statut</th></tr></thead>
        <tbody>{items.map(d => <tr key={d.id}><td className={cell}><Link className={link} href={`/mes-dossiers/${d.id}`}>{d.title || 'Brouillon sans titre'}</Link></td><td className={cell}>{d.organisation || '—'}</td><td className={cell}>{statusLabels[d.status]}{d.status === 'rejected' && d.moderation_note && <><br/><span className={hint}>Motif : {d.moderation_note}</span></>}</td></tr>)}</tbody></table></TableScroll>}
  </main>
}
