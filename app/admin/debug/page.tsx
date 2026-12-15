import Link from 'next/link'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/server/auth'
import db from '@/lib/server/db'
import { adminDebugEnabled, channelEnabled, getSettings, listApiKeys, lockedByEnvironment, numericSettings, recentRequests, serviceSwitches } from '@/lib/server/agent-gateway'
import { apiPermissions, caseCreateSchema, eventInputSchema, evidenceInputSchema, operations, permissionDescriptions } from '@/lib/agent-api'
import { AccountNav } from '@/components/account-nav'
import { CopyButton } from '@/components/copy-button'
import { agentExamples } from '@/lib/agent-examples'
import { revokeKeyAction, saveGatewaySettings } from './actions'
import { KeyForm } from './key-form'
import { ApiTester } from './api-tester'
import { TableScroll } from '@/components/ui/table-scroll'

export const dynamic = 'force-dynamic'

const dateTime = (ms: number | null) => ms === null ? '—' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(ms))
const settingLabels: Record<keyof typeof numericSettings, string> = {
  rateLimitPerMinute: 'Requêtes par minute et par clé', maxRequestBytes: 'Taille maximale d’une requête (octets)', maxFileBytes: 'Taille maximale d’une pièce (octets, 5 Mo au plus)',
  keyTtlDays: 'Validité par défaut des nouvelles clés (jours, 0 : sans expiration)', logRetentionDays: 'Conservation du journal des requêtes (jours)',
}
const keyStates = { active: 'Active', revoked: 'Révoquée', expired: 'Expirée' } as const
const serviceLabels = { gatewayEnabled: 'Agent Gateway (interrupteur général)', restEnabled: 'API REST', mcpEnabled: 'Serveur MCP' } as const

function Code({ text, label }: { text: string; label: string }) {
  return <div className="local-snippet"><pre className="local-code">{text}</pre><CopyButton text={text} label={label}/></div>
}

export default async function DebugPage({ searchParams }: { searchParams: Promise<{ erreur?: string; enregistre?: string; revoquee?: string }> }) {
  const admin = await requireUser(true)
  if (!adminDebugEnabled()) notFound()
  const p = await searchParams
  const h = await headers()
  const origin = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host') ?? '127.0.0.1:3000'}`
  const settings = getSettings(), keys = listApiKeys(), requests = recentRequests(30), examples = agentExamples(origin)
  // SQLite rows have a null prototype: copy them into plain objects for the client component.
  const users = (db.prepare('SELECT id, email, role FROM users WHERE active=1 ORDER BY email').all() as { id: number; email: string; role: string }[]).map(u => ({ id: u.id, email: u.email, role: u.role }))
  let database = 'opérationnelle'
  try { db.prepare('SELECT 1').get() } catch { database = 'en erreur' }

  return <main className="local-wrap"><AccountNav user={admin} current="/admin"/>
    <p><Link href="/admin">← ADMINISTRATION</Link></p>
    <h1>AGENTS ET API<span>.</span></h1>
    <p>Accès programmatique pour les scripts et les agents (Claude, Muse, etc.). Données de test uniquement. Chaque clé agit au nom d’un compte, dans la limite des permissions accordées : les dossiers sont créés en brouillon et rien n’est publié sans modération.</p>
    {p.erreur && <p role="alert" className="local-notice">{p.erreur}</p>}
    {p.enregistre && <p role="status" className="local-notice">Réglages enregistrés.</p>}
    {p.revoquee && <p role="status" className="local-notice">Clé révoquée : elle est refusée immédiatement.</p>}

    <nav aria-label="Sections de la page" className="local-toc"><ul>{[['services', 'État et réglages'], ['cles', 'Clés API'], ['endpoints', 'Endpoints'], ['exemples', 'Exemples curl'], ['mcp', 'Configuration MCP'], ['schemas', 'Schémas JSON'], ['test', 'Tester'], ['journal', 'Dernières requêtes']].map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}</ul></nav>

    <h2 id="services">ÉTAT ET RÉGLAGES</h2>
    <TableScroll label="État des services"><table className="local-table"><caption className="sr-only">État des services</caption><thead><tr><th scope="col">Service</th><th scope="col">État effectif</th><th scope="col">Adresse</th></tr></thead><tbody>
      <tr><td>Base de données</td><td>{database}</td><td>—</td></tr>
      <tr><td>Agent Gateway</td><td>{settings.gatewayEnabled ? 'Activée' : 'Désactivée'}</td><td>—</td></tr>
      <tr><td>API REST</td><td>{channelEnabled('rest', settings) ? 'Disponible' : 'Indisponible'}</td><td><code>{origin}/api/v1</code></td></tr>
      <tr><td>Serveur MCP</td><td>{channelEnabled('mcp', settings) ? 'Disponible' : 'Indisponible'}</td><td><code>{origin}/api/mcp</code></td></tr>
    </tbody></table></TableScroll>
    <p className="local-hint">Vérification publique : <Link href="/api/v1/health" prefetch={false}>/api/v1/health</Link>. La désactivation est appliquée par le serveur à chaque requête.</p>
    <form action={saveGatewaySettings} className="local-form">
      <fieldset className="local-checks"><legend>Services</legend>
        {(Object.keys(serviceSwitches) as (keyof typeof serviceSwitches)[]).map(name => <label key={name}><input type="checkbox" name={name} defaultChecked={settings[name]} disabled={lockedByEnvironment(name)}/> {serviceLabels[name]}{lockedByEnvironment(name) && <> — forcé à « désactivé » par <code>{serviceSwitches[name]}=false</code></>}</label>)}
      </fieldset>
      {(Object.keys(numericSettings) as (keyof typeof numericSettings)[]).map(name => <label key={name}>{settingLabels[name]}<input type="number" name={name} min={numericSettings[name].min} max={numericSettings[name].max} defaultValue={settings[name]} required/></label>)}
      <button>ENREGISTRER LES RÉGLAGES</button>
    </form>

    <h2 id="cles">CLÉS API</h2>
    <p>Une clé est associée à un compte actif et n’ouvre que ses propres dossiers, sans droit de modération. Elle est stockée hachée : la valeur complète n’est affichée qu’à la création.</p>
    <KeyForm users={users} permissions={apiPermissions.map(name => ({ name, description: permissionDescriptions[name] }))} defaultTtlDays={settings.keyTtlDays}/>
    {keys.length === 0 ? <p>Aucune clé.</p> : <TableScroll label="Clés API"><table className="local-table"><caption className="sr-only">Clés API</caption><thead><tr><th scope="col">Nom</th><th scope="col">Préfixe</th><th scope="col">Compte</th><th scope="col">Permissions</th><th scope="col">Expiration</th><th scope="col">Dernière utilisation</th><th scope="col">État</th></tr></thead><tbody>
      {keys.map(k => <tr key={k.id}><td>{k.name}</td><td><code>{k.keyPrefix}…</code></td><td>{k.userEmail}</td><td>{k.permissions.join(', ')}</td><td>{k.expiresAt === null ? 'Jamais' : dateTime(k.expiresAt)}</td><td>{dateTime(k.lastUsedAt)}</td>
        <td>{keyStates[k.state]}{k.revokedAt === null && <form action={revokeKeyAction}><input type="hidden" name="id" value={k.id}/><button aria-label={`Révoquer la clé ${k.name} (${k.keyPrefix})`}>RÉVOQUER</button></form>}</td></tr>)}
    </tbody></table></TableScroll>}

    <h2 id="endpoints">ENDPOINTS ET OUTILS MCP</h2>
    <p>Spécification OpenAPI : <Link href="/api/v1/openapi.json" prefetch={false}>/api/v1/openapi.json</Link>. Chaque opération REST est aussi un outil MCP du même nom.</p>
    <TableScroll label="Opérations disponibles"><table className="local-table"><caption className="sr-only">Opérations disponibles</caption><thead><tr><th scope="col">REST</th><th scope="col">Outil MCP</th><th scope="col">Permission</th></tr></thead><tbody>
      <tr><td><code>GET /api/v1/health</code></td><td>—</td><td>aucune</td></tr>
      {operations.map(op => <tr key={op.name}><td><code>{op.method} /api/v1{op.path}</code></td><td><code>{op.name}</code></td><td><code>{op.permission}</code></td></tr>)}
    </tbody></table></TableScroll>

    <h2 id="exemples">EXEMPLES CURL</h2>
    <p className="local-hint">Définissez d’abord la clé dans votre terminal : <code>export FUCKLOG_API_KEY=fl_…</code></p>
    {examples.curl.map(example => <section key={example.title} aria-label={example.title}><h3>{example.title}</h3><Code text={example.command} label={`COPIER : ${example.title}`}/></section>)}

    <h2 id="mcp">CONFIGURATION MCP</h2>
    <h3>Claude Code (ligne de commande)</h3>
    <Code text={examples.claudeCodeCommand} label="COPIER LA COMMANDE CLAUDE CODE"/>
    <h3>Fichier <code>.mcp.json</code> (Claude Code et clients compatibles)</h3>
    <Code text={examples.mcpJson} label="COPIER LA CONFIGURATION MCP"/>
    <p className="local-hint">Transport Streamable HTTP sans état, authentification <code>Authorization: Bearer</code>. Un agent hébergé à distance ne peut pas joindre une instance locale : voir <code>docs/agent-gateway.md</code>.</p>

    <h2 id="schemas">SCHÉMAS JSON</h2>
    {([['Création d’un dossier', caseCreateSchema], ['Événement de la chronologie', eventInputSchema], ['Pièce (JSON, base64)', evidenceInputSchema]] as const).map(([title, schema]) => <details key={title}><summary>{title}</summary><pre className="local-code">{JSON.stringify(schema, null, 2)}</pre></details>)}

    <h2 id="test">TESTER</h2>
    <p>Envoie de vraies requêtes depuis ce navigateur avec la clé saisie. Le dossier créé apparaît dans l’espace du compte associé à la clé.</p>
    <ApiTester example={examples.caseJson}/>

    <h2 id="journal">DERNIÈRES REQUÊTES</h2>
    <p className="local-hint">Métadonnées seulement : ni clé, ni contenu de requête, ni donnée de dossier. Conservation : {settings.logRetentionDays} jours.</p>
    {requests.length === 0 ? <p>Aucune requête.</p> : <TableScroll label="Dernières requêtes"><table className="local-table"><caption className="sr-only">Dernières requêtes</caption><thead><tr><th scope="col">Date</th><th scope="col">Canal</th><th scope="col">Opération</th><th scope="col">Clé</th><th scope="col">Statut</th><th scope="col">Durée</th></tr></thead><tbody>
      {requests.map(r => <tr key={r.id}><td>{dateTime(r.createdAt)}</td><td>{r.channel.toUpperCase()}</td><td><code>{r.operation}</code></td><td>{r.keyName ? `${r.keyName} (${r.userEmail})` : '—'}</td><td>{r.status}{r.errorCode && <> · <code>{r.errorCode}</code></>}</td><td>{r.durationMs} ms</td></tr>)}
    </tbody></table></TableScroll>}
  </main>
}
