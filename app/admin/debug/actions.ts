'use server'
import { notFound, redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/server/auth'
import { adminDebugEnabled, createApiKey, numericSettings, revokeApiKey, updateSettings, type SettingsUpdate } from '@/lib/server/agent-gateway'

/** Every action re-checks the administrator role and the debug switch: hiding the page is not a protection. */
async function requireDebugAdmin() {
  const admin = await requireUser(true)
  if (!adminDebugEnabled()) notFound()
  return admin
}

export async function saveGatewaySettings(f: FormData) {
  await requireDebugAdmin()
  const update: SettingsUpdate = { gatewayEnabled: f.get('gatewayEnabled') === 'on', restEnabled: f.get('restEnabled') === 'on', mcpEnabled: f.get('mcpEnabled') === 'on' }
  for (const name of Object.keys(numericSettings) as (keyof typeof numericSettings)[]) {
    const raw = String(f.get(name) ?? '').trim()
    if (raw) update[name] = Number(raw)
  }
  const invalid = updateSettings(update)
  redirect(invalid.length ? `/admin/debug?erreur=${encodeURIComponent(`Valeurs refusées : ${invalid.join(', ')}.`)}#services` : '/admin/debug?enregistre=1#services')
}

export type KeyFormState = { key?: string; name?: string; error?: string }
export async function createKeyAction(_previous: KeyFormState, f: FormData): Promise<KeyFormState> {
  const admin = await requireDebugAdmin()
  const ttl = String(f.get('ttlDays') ?? '').trim()
  const created = createApiKey({ userId: Number(f.get('userId')), name: String(f.get('name') ?? ''), permissions: f.getAll('permissions').map(String), ttlDays: ttl === '' ? undefined : Number(ttl), createdBy: admin.id })
  if (!created.ok) return { error: created.error }
  revalidatePath('/admin/debug')
  return { key: created.key, name: created.record.name }
}

export async function revokeKeyAction(f: FormData) {
  await requireDebugAdmin()
  revokeApiKey(Number(f.get('id')))
  redirect('/admin/debug?revoquee=1#cles')
}
