'use client'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="admin-gate"><div className="error-code">{'// ERREUR'}</div><h1>SUPER.<br/>MÊME NOUS,<br/>ON DÉCONNE<span>.</span></h1><p>Un problème empêche cette page de s’afficher. On peut au moins réessayer.</p><button className="button button-red" onClick={reset}>RÉESSAYER ↗</button></main>
}
