/** Ready-to-copy examples for /admin/debug, built for a given origin. Fictitious data only. */

export const exampleCase = {
  title: 'Ascenseur hors service',
  description: 'Un ascenseur est hors service malgré un état officiel indiquant un fonctionnement normal.',
  organization: 'Réseau de transport fictif',
  category: 'Accessibilité PMR',
  incidentDate: '2026-12-11',
  location: { city: 'Clichy', latitude: 48.904497, longitude: 2.321806 },
  events: [
    { type: 'fact', date: '2026-12-11', description: 'Constat de la panne.' },
    { type: 'fact', date: '2026-12-11', description: 'Consultation des informations officielles contradictoires.' },
  ],
}

const shellQuote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`

export function agentExamples(origin: string) {
  const api = `${origin}/api/v1`
  const auth = '-H "Authorization: Bearer $FUCKLOG_API_KEY"'
  const json = (value: unknown) => shellQuote(JSON.stringify(value, null, 2))
  const caseJson = JSON.stringify(exampleCase, null, 2)
  return {
    caseJson,
    curl: [
      { title: 'Vérifier l’état des services', command: `curl -s ${api}/health` },
      { title: 'Rechercher un organisme', command: `curl -s ${auth} "${api}/organizations?query=transport"` },
      { title: 'Créer un dossier avec sa chronologie (une seule requête)', command: `curl -s -X POST ${api}/cases \\\n  ${auth} \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: demo-case-001" \\\n  -d ${shellQuote(caseJson)}` },
      { title: 'Créer un brouillon incomplet', command: `curl -s -X POST ${api}/cases ${auth} -H "Content-Type: application/json" -d ${json({ title: 'Guichet fermé sans préavis' })}` },
      { title: 'Ajouter un événement (remplacer 1 par l’identifiant du dossier)', command: `curl -s -X POST ${api}/cases/1/events ${auth} -H "Content-Type: application/json" -d ${json({ type: 'complaint', date: '2026-12-12', description: 'Réclamation envoyée au service client.' })}` },
      { title: 'Joindre une pièce (fichier local du client)', command: `curl -s -X POST ${api}/cases/1/evidence ${auth} -F "file=@constat.pdf;type=application/pdf"` },
      { title: 'Modifier un dossier', command: `curl -s -X PATCH ${api}/cases/1 ${auth} -H "Content-Type: application/json" -d ${json({ category: 'Accessibilité PMR' })}` },
      { title: 'Soumettre à la modération', command: `curl -s -X POST ${api}/cases/1/submit ${auth}` },
      { title: 'MCP : lister les outils', command: `curl -s -X POST ${origin}/api/mcp ${auth} -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d ${json({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}` },
    ],
    claudeCodeCommand: `claude mcp add --transport http fucklog ${origin}/api/mcp --header "Authorization: Bearer $FUCKLOG_API_KEY"`,
    mcpJson: JSON.stringify({ mcpServers: { fucklog: { type: 'http', url: `${origin}/api/mcp`, headers: { Authorization: 'Bearer ${FUCKLOG_API_KEY}' } } } }, null, 2),
  }
}
