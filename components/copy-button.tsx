'use client'

import { useState } from 'react'

/** Copies a text and announces the result in a status region. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Copié.')
    } catch {
      setMessage('La copie a échoué : sélectionnez le texte manuellement.')
    }
  }
  return <span className="copy-button"><button type="button" onClick={copy}>{label}</button> <span role="status">{message}</span></span>
}
