import Link from 'next/link'
import type { User } from '@/lib/server/auth'
import { logout } from '@/app/actions'

/** Navigation de l'espace connecté : mêmes liens partout, page courante exposée par aria-current. */
export function AccountNav({ user, current }: { user: User; current: '/mes-dossiers' | '/compte' | '/admin' | null }) {
  const links = [['/', 'OBSERVATOIRE'], ['/mes-dossiers', 'MES DOSSIERS'], ['/compte', 'MON COMPTE'], ...(user.role === 'admin' ? [['/admin', 'ADMINISTRATION']] : [])] as const
  return <nav aria-label="Espace personnel" className="local-nav"><ul>{links.map(([href, label]) => <li key={href}><Link href={href} aria-current={href === current ? 'page' : undefined}>{label}</Link></li>)}</ul><form action={logout}><button>SE DÉCONNECTER</button></form></nav>
}
