import Link from 'next/link'
import { requireUser } from '@/lib/server/auth'
import db from '@/lib/server/db'
import { newDossier } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { statusLabels, type DossierStatus } from '@/lib/dossiers'
import { TableScroll } from '@/components/ui/table-scroll'

export default async function Page() {
  const user = await requireUser()
  const items = db.prepare('SELECT id,title,organisation,status,moderation_note FROM dossiers WHERE owner_id=? ORDER BY id DESC').all(user.id) as { id: number; title: string; organisation: string; status: DossierStatus; moderation_note: string }[]
  return <main className="local-wrap"><AccountNav user={user} current="/mes-dossiers"/>
    <h1>MES DOSSIERS<span>.</span></h1>
    <p>Utilisez uniquement des données de test. Les pièces et la chronologie détaillée restent privées.</p>
    <form action={newDossier}><button>CRÉER UN DOSSIER</button></form>
    {items.length === 0 ? <p>Vous n’avez encore aucun dossier.</p> :
      <TableScroll label="Mes dossiers et leur statut"><table className="local-table"><caption className="sr-only">Mes dossiers et leur statut</caption><thead><tr><th scope="col">Dossier</th><th scope="col">Organisme</th><th scope="col">Statut</th></tr></thead>
        <tbody>{items.map(d => <tr key={d.id}><td><Link href={`/mes-dossiers/${d.id}`}>{d.title || 'Brouillon sans titre'}</Link></td><td>{d.organisation || '—'}</td><td>{statusLabels[d.status]}{d.status === 'rejected' && d.moderation_note && <><br/><span className="local-hint">Motif : {d.moderation_note}</span></>}</td></tr>)}</tbody></table></TableScroll>}
  </main>
}
