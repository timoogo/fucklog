'use client'

import { useId, useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { prepareXMessage, xTextLimit } from '@/lib/dossiers'
import { asideBox, asideLabel } from '@/components/ui/styles'

const action = 'flex items-center justify-center gap-[9px] border-2 border-foreground bg-background p-3 text-[14px] font-black text-foreground hover:bg-foreground hover:text-background disabled:cursor-not-allowed disabled:opacity-60'

export function ShareDossier({ title, organisation }: { title: string; organisation: string }) {
  const [message, setMessage] = useState('')
  const [text, setText] = useState(() => prepareXMessage({ title, organisation }))
  const id = useId()
  const tooLong = text.length > xTextLimit

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setMessage('C’est copié. À partager sans oublier : ce dossier est fictif.')
    } catch {
      setMessage('La copie a raté. Le lien reste disponible dans la barre d’adresse.')
    }
  }

  function shareOnX() {
    const params = new URLSearchParams({ text: text.trim(), url: window.location.href })
    window.open(`https://x.com/intent/post?${params.toString()}`, '_blank', 'noopener,noreferrer')
  }

  return <div className={asideBox}><span className={asideLabel}>PARTAGER CE DOSSIER FICTIF</span>
    <div className="mb-3 grid gap-2"><label htmlFor={`${id}-text`} className="text-[14px] font-extrabold">Message pour X</label><textarea id={`${id}-text`} value={text} onChange={e => setText(e.target.value)} rows={5} className="w-full resize-y border-2 border-foreground bg-background p-2.5 text-[14px] leading-[1.4] text-foreground focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary aria-invalid:border-primary" aria-describedby={`${id}-count`} aria-invalid={tooLong}/><p id={`${id}-count`} className="text-[14px] text-muted-foreground">{text.length} / {xTextLimit} caractères, lien ajouté en plus.</p></div>
    <div className="flex flex-col gap-2"><button type="button" className={action} onClick={copyLink}><Copy size={16}/> Copier le lien</button><button type="button" className={action} onClick={shareOnX} disabled={tooLong || !text.trim()}><ExternalLink size={16}/> Partager sur X</button></div><p className="mt-3 text-[14px] leading-[1.5] empty:hidden" role="status">{message}</p></div>
}
