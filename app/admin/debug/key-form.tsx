'use client'

import { useActionState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { createKeyAction, type KeyFormState } from './actions'

type Props = { users: { id: number; email: string; role: string }[]; permissions: { name: string; description: string }[]; defaultTtlDays: number }

export function KeyForm({ users, permissions, defaultTtlDays }: Props) {
  const [state, action, pending] = useActionState<KeyFormState, FormData>(createKeyAction, {})
  return <>
    {state.key && <div className="local-notice" role="status"><p><strong>Clé « {state.name} » créée.</strong> Copiez-la maintenant : elle ne sera plus jamais affichée.</p><pre className="local-code">{state.key}</pre><CopyButton text={state.key} label="COPIER LA CLÉ"/></div>}
    {state.error && <p className="local-notice" role="alert">{state.error}</p>}
    <form action={action} className="local-form">
      <label>Nom de la clé<input name="name" required maxLength={100} placeholder="Claude Code sur mon poste"/></label>
      <label>Compte associé<select name="userId" required>{users.map(u => <option key={u.id} value={u.id}>{u.email}{u.role === 'admin' ? ' (administrateur)' : ''}</option>)}</select></label>
      <fieldset className="local-checks"><legend>Permissions</legend>
        {permissions.map(p => <label key={p.name}><input type="checkbox" name="permissions" value={p.name} defaultChecked/> <code>{p.name}</code> — {p.description}</label>)}
      </fieldset>
      <label>Validité en jours (0 : sans expiration)<input name="ttlDays" type="number" min={0} max={3650} defaultValue={defaultTtlDays} required/></label>
      <button disabled={pending}>{pending ? 'CRÉATION…' : 'GÉNÉRER LA CLÉ'}</button>
    </form>
  </>
}
