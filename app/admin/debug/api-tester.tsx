'use client'

import { useId, useState } from 'react'

/** Sends real requests to the REST API and the MCP server with a key typed by the administrator. Nothing is stored. */
export function ApiTester({ example }: { example: string }) {
  const id = useId()
  const [key, setKey] = useState('')
  const [body, setBody] = useState(example)
  const [result, setResult] = useState<{ label: string; text: string } | null>(null)
  const [pending, setPending] = useState(false)

  async function send(label: string, url: string, payload: string, headers: Record<string, string> = {}) {
    setPending(true)
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.trim()}`, ...headers }, body: payload })
      const text = await response.text()
      let pretty = text
      try { pretty = JSON.stringify(JSON.parse(text), null, 2) } catch { /* not JSON: show as is */ }
      setResult({ label: `${label} — HTTP ${response.status}`, text: pretty })
    } catch {
      setResult({ label, text: 'La requête a échoué (réseau).' })
    } finally {
      setPending(false)
    }
  }
  const createCase = () => send('Création REST', '/api/v1/cases', body, { 'Idempotency-Key': `debug-${crypto.randomUUID()}` })
  const listTools = () => send('MCP tools/list', '/api/mcp', JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), { Accept: 'application/json, text/event-stream' })

  return <div className="local-form">
    <label htmlFor={`${id}-key`}>Clé API (jamais enregistrée par cette page)</label>
    <input id={`${id}-key`} type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)}/>
    <label htmlFor={`${id}-body`}>Corps JSON de la création</label>
    <textarea id={`${id}-body`} rows={14} value={body} onChange={e => setBody(e.target.value)} className="local-code"/>
    <div><button type="button" onClick={createCase} disabled={pending || !key.trim()}>CRÉER UN DOSSIER DE TEST (REST)</button> <button type="button" onClick={listTools} disabled={pending || !key.trim()}>LISTER LES OUTILS (MCP)</button></div>
    <div role="status">{result && <><p><strong>{result.label}</strong></p><pre className="local-code">{result.text}</pre></>}</div>
  </div>
}
