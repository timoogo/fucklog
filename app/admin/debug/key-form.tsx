'use client'

import { useActionState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { createKeyAction, type KeyFormState } from './actions'
import { alertNotice, button, checkLabel, checks, checksLegend, codeBlock, form, formControl, formLabel, inlineCode, notice } from '@/components/ui/account-styles'

type Props = { users: { id: number; email: string; role: string }[]; permissions: { name: string; description: string }[]; defaultTtlDays: number }

export function KeyForm({ users, permissions, defaultTtlDays }: Props) {
  const [state, action, pending] = useActionState<KeyFormState, FormData>(createKeyAction, {})
  return <>
    {state.key && <div className={notice} role="status"><p><strong>Clé « {state.name} » créée.</strong> Copiez-la maintenant : elle ne sera plus jamais affichée.</p><pre className={codeBlock}>{state.key}</pre><CopyButton text={state.key} label="COPIER LA CLÉ"/></div>}
    {state.error && <p role="alert" className={alertNotice}>{state.error}</p>}
    <form action={action} className={form}>
      <label className={formLabel}>Nom de la clé<input className={formControl} name="name" required maxLength={100} placeholder="Claude Code sur mon poste"/></label>
      <label className={formLabel}>Compte associé<select className={formControl} name="userId" required>{users.map(u => <option key={u.id} value={u.id}>{u.email}{u.role === 'admin' ? ' (administrateur)' : ''}</option>)}</select></label>
      <fieldset className={checks}><legend className={checksLegend}>Permissions</legend>
        {permissions.map(p => <label className={checkLabel} key={p.name}><input className={formControl} type="checkbox" name="permissions" value={p.name} defaultChecked/> <code className={inlineCode}>{p.name}</code> — {p.description}</label>)}
      </fieldset>
      <label className={formLabel}>Validité en jours (0 : sans expiration)<input className={formControl} name="ttlDays" type="number" min={0} max={3650} defaultValue={defaultTtlDays} required/></label>
      <button className={button} disabled={pending}>{pending ? 'CRÉATION…' : 'GÉNÉRER LA CLÉ'}</button>
    </form>
  </>
}
