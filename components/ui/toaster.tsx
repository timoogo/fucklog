'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

export type Toast = { id: number; message: string; tone: 'success' | 'info' | 'error' }

/** Confirmations ponctuelles (pas pour chaque sauvegarde automatique : l'indicateur d'enregistrement s'en charge). */
export function useToasts(duration = 6000) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(1), timers = useRef(new Map<number, number>())
  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts(list => list.filter(t => t.id !== id))
  }, [])
  const notify = useCallback((message: string, tone: Toast['tone'] = 'success') => {
    const id = next.current++
    setToasts(list => [...list.slice(-2), { id, message, tone }])
    timers.current.set(id, window.setTimeout(() => dismiss(id), duration))
  }, [dismiss, duration])
  useEffect(() => { const map = timers.current; return () => map.forEach(timer => window.clearTimeout(timer)) }, [])
  return { toasts, notify, dismiss }
}

/** Zone de notifications, toujours présente dans la page pour que les annonces soient lues. */
export function Toaster({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return <div className="ui-toaster" role="status" aria-live="polite">
    {toasts.map(t => <div key={t.id} className={`ui-toast ui-toast-${t.tone}`}><span>{t.message}</span><button type="button" onClick={() => onDismiss(t.id)} aria-label="Fermer la notification"><X size={16} aria-hidden="true"/></button></div>)}
  </div>
}
