import type { EvidenceRecord } from '@/lib/server/cases'

export type UploadResult = { ok: true; evidence: EvidenceRecord } | { ok: false; message: string }
export type UploadOptions = { originalId?: number; replacesId?: number; onProgress?: (fraction: number) => void; signal?: AbortSignal }

/** Sends one evidence file with XMLHttpRequest, the only browser API that reports upload progress. Never throws. */
export function uploadEvidence(caseId: number, file: File, { originalId, replacesId, onProgress, signal }: UploadOptions = {}): Promise<UploadResult> {
  return new Promise(resolve => {
    const form = new FormData()
    form.append('file', file)
    if (originalId !== undefined) form.append('originalId', String(originalId))
    if (replacesId !== undefined) form.append('replacesId', String(replacesId))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/dossiers/${caseId}/preuves`)
    xhr.responseType = 'json'
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress?.(event.loaded / event.total) }
    xhr.onload = () => {
      const body = xhr.response as { ok?: boolean; evidence?: EvidenceRecord; message?: string } | null
      if (xhr.status >= 200 && xhr.status < 300 && body?.ok && body.evidence) resolve({ ok: true, evidence: body.evidence })
      else resolve({ ok: false, message: body?.message ?? (xhr.status === 413 ? 'Fichier trop volumineux.' : 'L’envoi a échoué. Réessayez.') })
    }
    xhr.onerror = () => resolve({ ok: false, message: 'Connexion perdue pendant l’envoi. Réessayez.' })
    xhr.onabort = () => resolve({ ok: false, message: 'Envoi annulé.' })
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}
