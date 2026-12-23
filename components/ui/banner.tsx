import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { cn } from '@/lib/utils'

export type BannerTone = 'info' | 'success' | 'error'
const icons = { info: Info, success: CheckCircle2, error: AlertTriangle }

/**
 * Bannière d'information, de réussite ou d'erreur. `live` l'annonce aux technologies d'assistance dès son apparition
 * (alerte pour une erreur, statut sinon) ; sans `live`, elle fait partie du contenu de la page.
 */
export function Banner({ tone = 'info', title, children, actions, live = false, className, id, tabIndex }: { tone?: BannerTone; title: ReactNode; children?: ReactNode; actions?: ReactNode; live?: boolean; className?: string; id?: string; tabIndex?: number }) {
  const Icon = icons[tone]
  return <div id={id} tabIndex={tabIndex} role={live ? (tone === 'error' ? 'alert' : 'status') : undefined} className={cn('my-4 flex items-start gap-3 border-2 border-foreground bg-background px-4 py-[.9rem] focus:outline-none', tone === 'error' && 'border-primary', tone === 'success' && 'border-[3px]', className)}>
    <Icon size={20} aria-hidden="true" className={cn('mt-[.1rem] shrink-0', tone === 'error' && 'text-primary')}/>
    <div className="grid min-w-0 flex-1 gap-[.4rem]"><strong>{title}</strong>{children && <div className="[&_p]:mt-0 [&_p]:mb-[.35rem]">{children}</div>}{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>
  </div>
}
