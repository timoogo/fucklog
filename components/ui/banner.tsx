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
  return <div id={id} tabIndex={tabIndex} role={live ? (tone === 'error' ? 'alert' : 'status') : undefined} className={cn('ui-banner', `ui-banner-${tone}`, className)}>
    <Icon size={20} aria-hidden="true" className="ui-banner-icon"/>
    <div className="ui-banner-body"><strong className="ui-banner-title">{title}</strong>{children && <div className="ui-banner-text">{children}</div>}{actions && <div className="ui-banner-actions">{actions}</div>}</div>
  </div>
}
