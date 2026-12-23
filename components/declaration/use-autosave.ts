'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { savablePayload, type DeclarationDraft } from '@/lib/declaration'
import { draftBackup, draftBackupKey } from '@/lib/client/draft-backup'
import type { ActionResult } from '@/app/declaration-actions'

export type SaveState =
  | { kind: 'idle' | 'pending' | 'saving'; savedAt: Date | null }
  | { kind: 'saved'; savedAt: Date }
  | { kind: 'error' | 'conflict'; savedAt: Date | null; message: string }
export type SaveDraft = (caseId: number, revision: number | null, fields: Record<string, string | string[]>) => Promise<ActionResult<{ revision: number }>>
export type DraftBackup = { revision: number; savedAt: number; draft: DeclarationDraft }

/**
 * Automatic draft saving:
 * - changes are grouped: one save after `delay` ms without typing, or right away on `flush` (step change, finalization, leaving the page);
 * - one request at a time, in order; a change made during a save triggers another one;
 * - every change is first copied to localStorage, cleared only once the server has stored that exact version,
 *   so nothing typed is lost if the save fails or the tab closes;
 * - a save based on an outdated revision is refused by the server (`conflict`) instead of overwriting another tab.
 */
export function useAutosave({ caseId, revision, save, delay = 1200, onRecover }: { caseId: number; revision: number; save: SaveDraft; delay?: number; onRecover?: () => void }) {
  const [state, setState] = useState<SaveState>({ kind: 'idle', savedAt: null })
  const revisionRef = useRef(revision)
  const unsaved = useRef<DeclarationDraft | null>(null)
  const chain = useRef<Promise<boolean>>(Promise.resolve(true))
  const timer = useRef<number | undefined>(undefined)
  const saving = useRef(false)
  const failed = useRef(false)
  const key = draftBackupKey(caseId)

  const flush = useCallback((force = false): Promise<boolean> => {
    window.clearTimeout(timer.current)
    chain.current = chain.current.then(async () => {
      const snapshot = unsaved.current
      if (!snapshot) return true
      saving.current = true
      setState(s => ({ kind: 'saving', savedAt: s.savedAt }))
      let result: Awaited<ReturnType<SaveDraft>>
      try {
        result = await save(caseId, force ? null : revisionRef.current, savablePayload(snapshot).payload)
      } catch {
        result = { ok: false, code: 'NETWORK', message: 'Connexion au serveur impossible.', details: [] }
      } finally {
        saving.current = false
      }
      if (!result.ok) {
        const failure = result
        failed.current = true
        setState(s => ({ kind: failure.code === 'CONFLICT' ? 'conflict' : 'error', savedAt: s.savedAt, message: failure.message }))
        return false
      }
      revisionRef.current = result.revision
      if (failed.current) { failed.current = false; onRecover?.() }
      if (unsaved.current === snapshot) {
        unsaved.current = null
        draftBackup.clear(key)
        setState({ kind: 'saved', savedAt: new Date() })
      }
      return true
    })
    return chain.current
  }, [caseId, key, onRecover, save])

  /** Saves until nothing typed is left unsaved, including a change made while another save was running. False as soon as a save fails. */
  const settle = useCallback(async (): Promise<boolean> => {
    do { if (!await flush()) return false } while (unsaved.current)
    return true
  }, [flush])

  /** Records a change: local copy now, server save shortly after. */
  const changed = useCallback((draft: DeclarationDraft) => {
    unsaved.current = draft
    draftBackup.write(key, { revision: revisionRef.current, savedAt: Date.now(), draft } satisfies DraftBackup)
    setState(s => s.kind === 'conflict' ? s : { kind: 'pending', savedAt: s.savedAt })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { void flush() }, delay)
  }, [delay, flush, key])

  /** After a finalization, the server revision moved on. */
  const setRevision = useCallback((value: number) => { revisionRef.current = value }, [])

  useEffect(() => {
    // Warn before leaving with unsaved changes, and try one last save when the page is hidden.
    const beforeUnload = (event: BeforeUnloadEvent) => { if (unsaved.current || saving.current) event.preventDefault() }
    const hidden = () => { if (document.visibilityState === 'hidden' && unsaved.current) void flush() }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('visibilitychange', hidden); window.clearTimeout(timer.current) }
  }, [flush])

  return { state, changed, flush, settle, setRevision }
}
