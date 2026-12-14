'use client'

import { useId, useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { prepareXMessage, xTextLimit } from '@/lib/dossiers'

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

  return <div className="aside-box"><span className="aside-label">PARTAGER CE DOSSIER FICTIF</span>
    <div className="share-message"><label htmlFor={`${id}-text`}>Message pour X</label><textarea id={`${id}-text`} value={text} onChange={e => setText(e.target.value)} rows={5} aria-describedby={`${id}-count`} aria-invalid={tooLong}/><p id={`${id}-count`}>{text.length} / {xTextLimit} caractères, lien ajouté en plus.</p></div>
    <div className="share-actions"><button type="button" onClick={copyLink}><Copy size={16}/> Copier le lien</button><button type="button" onClick={shareOnX} disabled={tooLong || !text.trim()}><ExternalLink size={16}/> Partager sur X</button></div><p className="share-feedback" role="status">{message}</p></div>
}
