import Link from 'next/link'
import type { User } from '@/lib/server/auth'
import { logout } from '@/app/actions'
import { button, link } from '@/components/ui/account-styles'
import { cn } from '@/lib/utils'

/** Navigation de l'espace connecté : mêmes liens partout, page courante exposée par aria-current. */
export function AccountNav({ user, current }: { user: User; current: '/mes-dossiers' | '/compte' | '/admin' | null }) {
  const links = [['/', 'OBSERVATOIRE'], ['/mes-dossiers', 'MES DOSSIERS'], ['/compte', 'MON COMPTE'], ...(user.role === 'admin' ? [['/admin', 'ADMINISTRATION']] : [])] as const
  return <nav aria-label="Espace personnel" className="flex flex-wrap items-center justify-between gap-4"><ul className="flex flex-wrap gap-5 font-extrabold">{links.map(([href, label]) => <li key={href} className="m-0"><Link href={href} className={cn(link, 'aria-[current=page]:text-primary')} aria-current={href === current ? 'page' : undefined}>{label}</Link></li>)}</ul><form action={logout}><button className={button}>SE DÉCONNECTER</button></form></nav>
}
