'use client'

import { errorCode, errorPage, errorText, errorTitle } from '@/components/ui/styles'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className={errorPage}><div className={errorCode}>{'// ERREUR'}</div><h1 className={errorTitle}>SUPER.<br/>MÊME NOUS,<br/>ON DÉCONNE<span className="text-primary">.</span></h1><p className={errorText}>Un problème empêche cette page de s’afficher. On peut au moins réessayer.</p><button className="inline-flex min-h-[54px] items-center justify-center gap-[30px] border-2 border-primary bg-primary px-5 py-3.5 text-[14px] font-black text-primary-foreground hover:border-foreground hover:bg-foreground" onClick={reset}>RÉESSAYER ↗</button></main>
}
