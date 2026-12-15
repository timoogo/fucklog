'use client'
import { useId, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { FileText, Film, Link2, Upload } from 'lucide-react'
import { addEvidenceLink, changeEvidenceVisibility, deleteEvidence } from '@/app/declaration-actions'
import { evidenceLimit, evidenceTypes, maxEvidenceBytes, maxVideoBytes } from '@/lib/dossiers'
import type { EvidenceRecord, EvidenceVisibility } from '@/lib/server/cases'
import { uploadEvidence } from '@/lib/client/upload-evidence'
import { Banner } from '@/components/ui/banner'
import { WordRepeat } from '@/components/word-repeat'

const accept = 'image/png,image/jpeg,image/webp,application/pdf,text/plain,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,video/mp4,video/webm'
type PendingUpload = { key: number; name: string; progress: number; error: string | null; file: File; options: { originalId?: number; replacesId?: number } }
const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.ceil(bytes / 1024))} Ko`
const typeLabel = (e: EvidenceRecord) => e.kind === 'link' ? 'Lien externe' : evidenceTypes[e.mime as keyof typeof evidenceTypes] ?? e.mime

type Props = { caseId: number; evidence: EvidenceRecord[]; setEvidence: (update: (list: EvidenceRecord[]) => EvidenceRecord[]) => void; notify: (message: string) => void }

/**
 * Étape 4 : justificatifs. Tout est privé par défaut ; chaque élément peut être rendu publiable individuellement.
 * Un original peut recevoir une version anonymisée (importée à la main) : seule celle-ci peut alors être publiée.
 */
export function EvidenceStep({ caseId, evidence, setEvidence, notify }: Props) {
  const [uploads, setUploads] = useState<PendingUpload[]>([])
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [link, setLink] = useState({ url: '', name: '' })
  const [linkError, setLinkError] = useState('')
  const next = useRef(1)
  const fileInput = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null)
  const id = useId()
  /** A removed item takes its focused button with it: focus the next item, or the file picker. */
  const focusAfterRemoval = (index: number) => window.requestAnimationFrame(() => {
    const items = list.current?.querySelectorAll<HTMLElement>(':scope > li')
    ;(items?.[Math.min(index, items.length - 1)]?.querySelector<HTMLElement>('select, button') ?? fileInput.current)?.focus()
  })

  const patchUpload = (key: number, patch: Partial<PendingUpload>) => setUploads(list => list.map(u => u.key === key ? { ...u, ...patch } : u))
  async function send(upload: PendingUpload) {
    const result = await uploadEvidence(caseId, upload.file, { ...upload.options, onProgress: progress => patchUpload(upload.key, { progress }) })
    if (!result.ok) { patchUpload(upload.key, { error: result.message, progress: 0 }); return }
    setUploads(list => list.filter(u => u.key !== upload.key))
    setEvidence(list => {
      const others = list.filter(e => e.id !== result.evidence.id && !(upload.options.originalId !== undefined && e.original_id === upload.options.originalId))
      const withOriginalPrivate = upload.options.originalId === undefined ? others : others.map(e => e.id === upload.options.originalId ? { ...e, visibility: 'private' as const } : e)
      return [...withOriginalPrivate, result.evidence].sort((a, b) => (a.original_id ?? a.id) - (b.original_id ?? b.id) || a.id - b.id)
    })
    notify(upload.options.replacesId ? `« ${result.evidence.name} » a remplacé le fichier précédent. Il est privé.` : upload.options.originalId ? `Version anonymisée « ${result.evidence.name} » ajoutée.` : `« ${result.evidence.name} » ajouté, privé par défaut.`)
  }
  function start(files: FileList | File[], options: PendingUpload['options'] = {}) {
    setError('')
    const refused: string[] = []
    for (const file of Array.from(files)) {
      if (file.size > evidenceLimit(file.type)) { refused.push(`${file.name} : ${file.type.startsWith('video/') ? `vidéo de ${maxVideoBytes / 1024 / 1024} Mo maximum` : `${maxEvidenceBytes / 1024 / 1024} Mo maximum`}`); continue }
      const upload: PendingUpload = { key: next.current++, name: file.name, progress: 0, error: null, file, options }
      setUploads(list => [...list, upload])
      void send(upload)
    }
    if (refused.length) setError(`Fichier${refused.length > 1 ? 's' : ''} trop volumineux, non envoyé${refused.length > 1 ? 's' : ''} : ${refused.join(' ; ')}.`)
  }
  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    if (event.dataTransfer.files.length) start(event.dataTransfer.files)
  }
  async function addLink(event: FormEvent) {
    event.preventDefault()
    setLinkError('')
    const result = await addEvidenceLink(caseId, link.url, link.name).catch(() => null)
    if (!result) { setLinkError('Le serveur ne répond pas. Réessayez.'); return }
    if (!result.ok) { setLinkError(result.message); return }
    setEvidence(list => [...list, result.evidence])
    setLink({ url: '', name: '' })
    notify(`Lien « ${result.evidence.name} » ajouté, privé par défaut.`)
  }

  return <div className="decl-evidence">
    <div className={dragging ? 'decl-dropzone decl-dropzone-active' : 'decl-dropzone'} onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      <Upload size={28} aria-hidden="true"/>
      <p><strong>Glissez vos fichiers ici</strong> ou</p>
      <label className="decl-button decl-file-button">Choisir des fichiers<input ref={fileInput} type="file" multiple accept={accept} className="sr-only" aria-describedby={`${id}-formats`} onChange={e => { if (e.target.files?.length) start(e.target.files); e.target.value = '' }}/></label>
      <p id={`${id}-formats`} className="decl-hint">Images (PNG, JPEG, WebP), PDF, texte, Word : 5 Mo maximum. Vidéos MP4 ou WebM : 25 Mo maximum. Tout est privé par défaut.</p>
    </div>
    {error && <Banner tone="error" live title="Envoi impossible">{error}</Banner>}

    {uploads.length > 0 && <ul className="decl-uploads" aria-label="Envois en cours">{uploads.map(u => <li key={u.key}>
      <span>{u.name}</span>
      {u.error ? <>
        <span role="alert" className="decl-error">{u.error}</span>
        <span className="decl-actions"><button type="button" className="decl-button-secondary" onClick={() => { patchUpload(u.key, { error: null }); void send(u) }}>Réessayer</button>
          <button type="button" className="decl-button-secondary" onClick={() => setUploads(list => list.filter(x => x.key !== u.key))} aria-label={`Abandonner l’envoi de ${u.name}`}>Abandonner</button></span>
      </> : <><progress value={u.progress} max={1} aria-label={`Envoi de ${u.name}`}/><span className="decl-hint">{Math.round(u.progress * 100)} %</span></>}
    </li>)}</ul>}

    {evidence.length === 0 && uploads.length === 0 ? <div className="decl-empty">
      <WordRepeat word="preuves" rows={2} alternate speed={60} variant="outline" className="text-[length:clamp(2.5rem,9vw,4.5rem)] text-muted"/>
      <p><strong>Aucun justificatif pour l’instant.</strong> Captures, factures, courriers, vidéos ou liens : ils sont facultatifs, mais renforcent le dossier.</p>
    </div> : <ul ref={list} className="decl-evidence-list" aria-label="Justificatifs du dossier">{evidence.map((item, index) =>
      <EvidenceItem key={item.id} item={item} onRemoved={() => focusAfterRemoval(index)} caseId={caseId} hasVersion={evidence.some(e => e.original_id === item.id)} originalName={evidence.find(e => e.id === item.original_id)?.name}
        onUpload={(files, options) => start(files, options)} setEvidence={setEvidence} notify={notify}/>)}</ul>}

    <form className="decl-link-form" onSubmit={addLink} aria-labelledby={`${id}-lien`}>
      <h3 id={`${id}-lien`}>Ajouter un lien externe</h3>
      <div className="decl-row">
        <div className="decl-field"><label htmlFor={`${id}-url`}>Adresse du lien <span className="decl-required">(obligatoire)</span></label><input id={`${id}-url`} type="url" value={link.url} onChange={e => setLink(l => ({ ...l, url: e.target.value }))} placeholder="https://" required/></div>
        <div className="decl-field"><label htmlFor={`${id}-titre`}>Titre <span className="decl-optional">(facultatif)</span></label><input id={`${id}-titre`} value={link.name} maxLength={200} onChange={e => setLink(l => ({ ...l, name: e.target.value }))}/></div>
      </div>
      {linkError && <p role="alert" className="decl-error">{linkError}</p>}
      <button type="submit" className="decl-button-secondary" disabled={!link.url.trim()}>Ajouter le lien</button>
    </form>
  </div>
}

function EvidenceItem({ item, caseId, hasVersion, originalName, onUpload, onRemoved, setEvidence, notify }: { item: EvidenceRecord; onRemoved: () => void; caseId: number; hasVersion: boolean; originalName?: string; onUpload: (files: FileList, options: PendingUpload['options']) => void; setEvidence: Props['setEvidence']; notify: Props['notify'] }) {
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState('')
  const deleteButton = useRef<HTMLButtonElement>(null), confirmButton = useRef<HTMLButtonElement>(null)
  const id = useId()
  const isOriginalFile = item.kind === 'file' && item.original_id === null
  const preview = `/api/preuves/${item.id}?apercu=1`

  async function visibility(value: EvidenceVisibility) {
    setMessage('')
    const result = await changeEvidenceVisibility(caseId, item.id, value).catch(() => null)
    if (!result?.ok) { setMessage(result?.message ?? 'Le serveur ne répond pas. Réessayez.'); return }
    setEvidence(list => list.map(e => e.id === item.id ? result.evidence : e))
    notify(value === 'public' ? `« ${item.name} » pourra être publié avec le dossier.` : `« ${item.name} » est privé.`)
  }
  async function remove() {
    const result = await deleteEvidence(caseId, item.id).catch(() => null)
    if (!result?.ok) { setConfirming(false); setMessage(result?.message ?? 'Le serveur ne répond pas. Réessayez.'); return }
    setEvidence(list => list.filter(e => e.id !== item.id && e.original_id !== item.id))
    onRemoved()
    notify(`« ${item.name} » supprimé${hasVersion ? ', avec sa version anonymisée' : ''}.`)
  }

  return <li className={item.original_id !== null ? 'decl-evidence-item decl-evidence-version' : 'decl-evidence-item'}>
    <div className="decl-evidence-preview">
      {item.kind === 'file' && item.mime.startsWith('image/') ? (
        // next/image would fetch through the image optimizer, without the session cookie: private evidence must be loaded directly.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="" loading="lazy"/>) : item.kind === 'link' ? <Link2 size={28} aria-hidden="true"/> : item.mime.startsWith('video/') ? <Film size={28} aria-hidden="true"/> : <FileText size={28} aria-hidden="true"/>}
    </div>
    <div className="decl-evidence-body">
      <h4 id={`${id}-nom`}>{item.name}</h4>
      <p className="decl-hint">{typeLabel(item)}{item.kind === 'file' && ` · ${size(item.size)}`}
        {item.original_id !== null ? <> · <span className="decl-badge">Version anonymisée{originalName && ` de « ${originalName} »`}</span></> : item.kind === 'file' && <> · <span className="decl-badge">Original</span></>}</p>
      <p className="decl-evidence-links">{item.kind === 'link' ? <a href={item.url} target="_blank" rel="noopener noreferrer nofollow">Ouvrir le lien (nouvel onglet)</a>
        : <>{!item.mime.startsWith('text/') && !item.mime.includes('word') && <a href={preview} target="_blank" rel="noopener">Aperçu (nouvel onglet)</a>} <a href={`/api/preuves/${item.id}`}>Télécharger</a></>}</p>

      <div className="decl-field decl-visibility">
        <label htmlFor={`${id}-visibilite`}>Visibilité de « {item.name} »</label>
        <select id={`${id}-visibilite`} value={item.visibility} disabled={hasVersion} onChange={e => void visibility(e.target.value as EvidenceVisibility)} aria-describedby={`${id}-visibilite-aide`}>
          <option value="private">Privé : vous et la modération</option>
          <option value="public">Publiable avec le dossier</option>
        </select>
        <p id={`${id}-visibilite-aide`} className="decl-hint">{hasVersion ? 'L’original reste privé : c’est sa version anonymisée qui peut être publiée.'
          : item.visibility === 'public' && isOriginalFile ? 'Attention : l’original sera publié tel quel si le dossier l’est. Vérifiez qu’il ne contient aucune donnée personnelle, ou ajoutez une version anonymisée.'
          : 'Rien n’est publié automatiquement : la publication du dossier reste soumise à la modération.'}</p>
      </div>
      {message && <p role="alert" className="decl-error">{message}</p>}

      <div className="decl-actions">
        {item.kind === 'file' && <label className="decl-button-secondary decl-file-button">Remplacer<input type="file" accept={accept} className="sr-only" aria-describedby={`${id}-nom`} onChange={e => { if (e.target.files?.length) onUpload(e.target.files, { replacesId: item.id }); e.target.value = '' }}/></label>}
        {isOriginalFile && !hasVersion && <label className="decl-button-secondary decl-file-button">Ajouter une version anonymisée<input type="file" accept={accept} className="sr-only" aria-describedby={`${id}-nom`} onChange={e => { if (e.target.files?.length) onUpload(e.target.files, { originalId: item.id }); e.target.value = '' }}/></label>}
        {confirming ? <span className="decl-confirm" role="group" aria-label={`Confirmer la suppression de ${item.name}`}>
          <span>Supprimer définitivement{hasVersion ? ' (avec sa version anonymisée)' : ''} ?</span>
          <button ref={confirmButton} type="button" className="decl-button-danger" onClick={remove}>Oui, supprimer</button>
          <button type="button" className="decl-button-secondary" onClick={() => { setConfirming(false); window.requestAnimationFrame(() => deleteButton.current?.focus()) }}>Annuler</button>
        </span> : <button ref={deleteButton} type="button" className="decl-button-secondary" onClick={() => { setConfirming(true); window.requestAnimationFrame(() => confirmButton.current?.focus()) }} aria-label={`Supprimer ${item.name}`}>Supprimer</button>}
      </div>
    </div>
  </li>
}
