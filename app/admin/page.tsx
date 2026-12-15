import Link from 'next/link'
import { requireUser } from '@/lib/server/auth'
import db from '@/lib/server/db'
import { referenceLists } from '@/lib/server/data'
import { addReference, deleteReference, setUserRole, setUserStatus } from '@/app/actions'
import { AccountNav } from '@/components/account-nav'
import { slugify } from '@/lib/dossiers'
import { adminDebugEnabled } from '@/lib/server/agent-gateway'
import { listOrganisationsForAdmin } from '@/lib/server/organisations'
import { TableScroll } from '@/components/ui/table-scroll'

type Item = { id: number; title: string; organisation: string; email: string; evidence: number; date: string | null }
const listDossiers = (status: 'submitted' | 'published') => db.prepare(`SELECT dossiers.id, dossiers.title, dossiers.organisation, users.email, (SELECT COUNT(*) FROM evidence WHERE evidence.dossier_id=dossiers.id) AS evidence, dossiers.published_at AS date
  FROM dossiers JOIN users ON users.id=dossiers.owner_id WHERE dossiers.status=? ORDER BY dossiers.id ${status === 'submitted' ? 'ASC' : 'DESC'}`).all(status) as Item[]

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; decision?: string }> }) {
  const admin = await requireUser(true), p = await searchParams
  const submitted = listDossiers('submitted'), published = listDossiers('published'), refs = referenceLists()
  const provisional = listOrganisationsForAdmin().filter(o => o.status === 'provisional').length
  const users = db.prepare('SELECT users.id, users.email, users.role, users.active, (SELECT COUNT(*) FROM dossiers WHERE owner_id=users.id) AS dossiers FROM users ORDER BY users.id').all() as { id: number; email: string; role: string; active: number; dossiers: number }[]
  const headers = <tr><th scope="col">Dossier</th><th scope="col">Organisme</th><th scope="col">Contributeur</th><th scope="col">Pièces</th></tr>

  return <main className="local-wrap"><AccountNav user={admin} current="/admin"/>
    <h1>ADMINISTRATION<span>.</span></h1>
    <p>Connecté : {admin.email} · données de test uniquement.</p>
    {adminDebugEnabled() && <p><Link href="/admin/debug">AGENTS ET API : CLÉS, MCP ET DEBUG ↗</Link></p>}
    {p.erreur && <p role="alert" className="local-notice">{p.erreur}</p>}
    {p.decision && <p role="status" className="local-notice">Décision enregistrée.</p>}

    <h2 id="a-examiner">DOSSIERS À EXAMINER ({submitted.length})</h2>
    {submitted.length === 0 ? <p>Aucun dossier soumis.</p> : <TableScroll label="Dossiers à examiner"><table className="local-table"><thead>{headers}</thead><tbody>{submitted.map(d => <tr key={d.id}><td><Link href={`/mes-dossiers/${d.id}`}>Examiner : {d.title}</Link></td><td>{d.organisation}</td><td>{d.email}</td><td>{d.evidence}</td></tr>)}</tbody></table></TableScroll>}

    <h2 id="publies">DOSSIERS PUBLIÉS ({published.length})</h2>
    {published.length === 0 ? <p>Aucun dossier publié.</p> : <TableScroll label="Dossiers publiés"><table className="local-table"><thead>{headers}</thead><tbody>{published.map(d => <tr key={d.id}><td><Link href={`/mes-dossiers/${d.id}`}>Modifier ou retirer : {d.title}</Link> · <Link href={`/dossiers/${d.id}-${slugify(d.title)}`}>page publique de « {d.title} »</Link></td><td>{d.organisation}</td><td>{d.email}</td><td>{d.evidence}</td></tr>)}</tbody></table></TableScroll>}

    <h2 id="organismes">ORGANISMES</h2>
    <p>{provisional > 0 ? `${provisional} organisme${provisional > 1 ? 's' : ''} provisoire${provisional > 1 ? 's' : ''} à vérifier.` : 'Aucun organisme provisoire à vérifier.'} <Link href="/admin/organismes">GÉRER LES ORGANISMES ↗</Link></p>

    <h2 id="referentiels">CATÉGORIES ET CONSÉQUENCES</h2>
    <p className="local-hint">Ces listes sont proposées aux contributeurs lors de la déclaration. Retirer une entrée ne modifie pas les dossiers existants.</p>
    {([['categories', 'Catégories', refs.categories], ['consequences', 'Conséquences', refs.consequences]] as const).map(([type, label, values]) => <section key={type} aria-labelledby={`ref-${type}`}><h3 id={`ref-${type}`}>{label}</h3>
      {values.length === 0 ? <p>Aucune entrée.</p> : <ul>{values.map(name => <li key={name}>{name}<form action={deleteReference} className="local-inline"><input type="hidden" name="type" value={type}/><input type="hidden" name="name" value={name}/><button aria-label={`Retirer ${name} des ${label.toLowerCase()}`}>RETIRER</button></form></li>)}</ul>}</section>)}
    <form action={addReference} className="local-form"><label>Type<select name="type"><option value="categories">Catégorie</option><option value="consequences">Conséquence</option></select></label><label>Nom<input name="name" required maxLength={100}/></label><button>AJOUTER AU RÉFÉRENTIEL</button></form>

    <h2 id="utilisateurs">UTILISATEURS</h2>
    <TableScroll label="Utilisateurs"><table className="local-table"><thead><tr><th scope="col">Adresse</th><th scope="col">Rôle</th><th scope="col">État</th><th scope="col">Dossiers</th><th scope="col">Actions</th></tr></thead>
      <tbody>{users.map(x => <tr key={x.id}><td>{x.email}</td><td>{x.role === 'admin' ? 'Administrateur' : 'Contributeur'}</td><td>{x.active ? 'Actif' : 'Désactivé'}</td><td>{x.dossiers}</td>
        <td>{x.id === admin.id ? 'Votre compte' : <><form action={setUserStatus}><input type="hidden" name="id" value={x.id}/><button aria-label={`${x.active ? 'Désactiver' : 'Réactiver'} ${x.email}`}>{x.active ? 'DÉSACTIVER' : 'RÉACTIVER'}</button></form><form action={setUserRole}><input type="hidden" name="id" value={x.id}/><button aria-label={`${x.role === 'admin' ? 'Retirer admin' : 'Nommer admin'} : ${x.email}`}>{x.role === 'admin' ? 'RETIRER ADMIN' : 'NOMMER ADMIN'}</button></form></>}</td></tr>)}</tbody></table></TableScroll>
  </main>
}
