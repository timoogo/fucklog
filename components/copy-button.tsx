'use client'

import { useState } from 'react'
import { button } from '@/components/ui/account-styles'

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
  return <span><button type="button" className={button} onClick={copy}>{label}</button> <span role="status" className="text-[.9rem]">{message}</span></span>
}
