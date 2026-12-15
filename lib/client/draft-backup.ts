/**
 * Copy of the unsaved draft in this browser's localStorage, so a failed save, a lost connection or a closed tab
 * never loses what was typed. Exposed as an external store for useSyncExternalStore. Storage errors (private mode, quota) are ignored:
 * the server save remains the reference.
 */
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(listener => listener())

export const draftBackupKey = (caseId: number) => `fucklog:brouillon:${caseId}`
export const draftBackup = {
  read(key: string): string | null { try { return window.localStorage.getItem(key) } catch { return null } },
  write(key: string, value: unknown) { try { window.localStorage.setItem(key, JSON.stringify(value)) } catch { /* see above */ } emit() },
  clear(key: string) { try { window.localStorage.removeItem(key) } catch { /* see above */ } emit() },
  subscribe(listener: () => void) {
    listeners.add(listener)
    window.addEventListener('storage', listener)
    return () => { listeners.delete(listener); window.removeEventListener('storage', listener) }
  },
}
