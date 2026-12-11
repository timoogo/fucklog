'use client'

import { useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'

export function ShareDossier({ title }: { title: string }) {
  const [message, setMessage] = useState('')

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setMessage('C’est copié. À partager sans oublier : ce dossier est fictif.')
    } catch {
      setMessage('La copie a raté. Le lien reste disponible dans la barre d’adresse.')
    }
  }

  function shareOnX() {
    const params = new URLSearchParams({ text: `Exemple fictif sur FuckLog : ${title}`, url: window.location.href })
    window.open(`https://x.com/intent/post?${params.toString()}`, '_blank', 'noopener,noreferrer')
  }

  return <div className="aside-box"><span className="aside-label">PARTAGER CE DOSSIER FICTIF</span><div className="share-actions"><button type="button" onClick={copyLink}><Copy size={16}/> Copier le lien</button><button type="button" onClick={shareOnX}><ExternalLink size={16}/> Partager sur X</button></div><p className="share-feedback" role="status">{message}</p></div>
}
