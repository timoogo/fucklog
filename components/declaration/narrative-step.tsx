'use client'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Pencil, Plus, X } from 'lucide-react'
import { listLimits, normalizeKeywords, sameKeyword, suggestKeywords } from '@/lib/dossiers'
import type { DeclarationDraft, FieldErrors } from '@/lib/declaration'
import { Field, fieldId } from './field'
import { buttonSecondary, chip, control, fieldset, fields, focusRing, hint, legend, requirement, statusText, textarea } from './styles'
import { cn } from '@/lib/utils'

type Props = { draft: DeclarationDraft; update: (patch: Partial<DeclarationDraft>) => void; errors: FieldErrors }
const chipButton = `m-0 inline-flex cursor-pointer bg-transparent p-[.3rem] font-bold text-foreground ${focusRing}`
const privateHint = 'Privé : visible par vous et la modération uniquement.'

/** Étape 3 : titre et faits (obligatoires), précisions facultatives et privées, mots-clés. */
export function NarrativeStep({ draft, update, errors }: Props) {
  const area = (field: 'description' | 'consequences_detail' | 'expectations' | 'steps_taken', label: string, options: { required?: boolean; hint: string; rows: number }) =>
    <Field id={fieldId(field)} label={label} required={options.required} optional={!options.required} hint={options.hint} error={errors[field]}>
      {props => <textarea {...props} className={textarea} value={draft[field]} rows={options.rows} maxLength={field === 'description' ? 20000 : 5000} onChange={e => update({ [field]: e.target.value })}/>}
    </Field>
  return <div className={fields}>
    <Field id={fieldId('title')} label="Titre" required hint="Une phrase factuelle, publiée avec le dossier." error={errors.title}>
      {props => <input {...props} value={draft.title} maxLength={200} onChange={e => update({ title: e.target.value })}/>}
    </Field>
    {area('description', 'Description des faits', { required: true, rows: 8, hint: 'Ce qui s’est passé, dans l’ordre. Publiée avec le dossier : n’indiquez aucun nom, adresse ou numéro personnel. Séparez les paragraphes par une ligne vide.' })}
    {area('consequences_detail', 'Conséquences détaillées', { rows: 4, hint: privateHint })}
    {area('expectations', 'Attentes envers l’organisme', { rows: 4, hint: privateHint })}
    {area('steps_taken', 'Démarches déjà entreprises', { rows: 4, hint: `Appels, courriers, réclamations… ${privateHint}` })}
    <KeywordEditor draft={draft} onChange={keywords => update({ keywords })}/>
  </div>
}

/** Mots-clés : ajout, modification, suppression, sans doublon ; suggestions tirées du récit, jamais imposées. */
function KeywordEditor({ draft, onChange }: { draft: DeclarationDraft; onChange: (keywords: string[]) => void }) {
  const [value, setValue] = useState('')
  const [message, setMessage] = useState('')
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null)
  const keywords = draft.keywords
  const narrative = [draft.title, draft.description, draft.consequences_detail, draft.steps_taken].join('\n')
  const suggestions = useMemo(() => suggestKeywords(narrative, keywords), [narrative, keywords])
  const full = keywords.length >= listLimits.items

  function add(raw: string, source: 'input' | 'suggestion') {
    const keyword = raw.replace(/\s+/g, ' ').trim()
    if (!keyword) return
    if (keywords.some(k => sameKeyword(k, keyword))) { setMessage(`« ${keyword} » est déjà dans les mots-clés.`); return }
    if (keyword.length > listLimits.keyword) { setMessage(`Un mot-clé fait ${listLimits.keyword} caractères au maximum.`); return }
    if (full) { setMessage(`${listLimits.items} mots-clés au maximum.`); return }
    onChange(normalizeKeywords([...keywords, keyword]))
    setMessage(`Mot-clé « ${keyword} » ajouté.`)
    if (source === 'input') setValue('')
  }
  function remove(keyword: string, index: number) {
    onChange(keywords.filter(k => k !== keyword))
    setMessage(`Mot-clé « ${keyword} » retiré.`)
    // The focused button disappears: move to the next keyword, or to the input.
    window.requestAnimationFrame(() => (list.current?.querySelectorAll<HTMLButtonElement>('button[data-remove]')[Math.min(index, keywords.length - 2)] ?? input.current)?.focus())
  }
  function edit(keyword: string) {
    onChange(keywords.filter(k => k !== keyword))
    setValue(keyword)
    setMessage(`Modification du mot-clé « ${keyword} » : corrigez-le puis validez avec Entrée.`)
    input.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') { event.preventDefault(); add(value, 'input') } }

  return <fieldset className={fieldset}>
    <legend className={legend}>Mots-clés <span className={requirement}>(facultatif)</span></legend>
    <p className={hint} id="mots-cles-aide">Ils aident à retrouver et regrouper les dossiers similaires, et sont publiés avec le dossier.</p>
    {keywords.length > 0 && <ul className="flex flex-wrap gap-[.4rem]" ref={list} aria-label="Mots-clés retenus">{keywords.map((k, index) => <li key={k} className={cn(chip, 'pr-1')}>
      <span>{k}</span>
      <button type="button" className={chipButton} onClick={() => edit(k)} aria-label={`Modifier le mot-clé ${k}`}><Pencil size={14} aria-hidden="true"/></button>
      <button type="button" className={chipButton} data-remove onClick={() => remove(k, index)} aria-label={`Retirer le mot-clé ${k}`}><X size={14} aria-hidden="true"/></button>
    </li>)}</ul>}
    <div className="flex flex-wrap gap-2">
      <label htmlFor={fieldId('keywords')} className="sr-only">Nouveau mot-clé</label>
      <input ref={input} className={cn(control, 'flex-[1_1_12rem]')} id={fieldId('keywords')} value={value} onChange={e => setValue(e.target.value)} onKeyDown={onKeyDown} maxLength={listLimits.keyword} placeholder="Nouveau mot-clé" aria-describedby="mots-cles-aide" disabled={full}/>
      <button type="button" className={buttonSecondary} onClick={() => add(value, 'input')} disabled={full || !value.trim()}>Ajouter</button>
    </div>
    {suggestions.length > 0 && !full && <div>
      <p id="suggestions-aide" className="mt-0 mb-[.4rem] text-[.9rem]">Suggestions tirées de votre récit, à ajouter si elles vous conviennent :</p>
      <ul className="flex flex-wrap gap-[.4rem]" aria-labelledby="suggestions-aide">{suggestions.map(s => <li key={s} className="m-0"><button type="button" className={cn('m-0 inline-flex cursor-pointer items-center gap-1 border-2 border-dashed border-foreground bg-white px-[.6rem] py-[.3rem] font-semibold text-foreground', focusRing)} onClick={() => add(s, 'suggestion')} aria-label={`Ajouter le mot-clé suggéré ${s}`}><Plus size={14} aria-hidden="true"/> {s}</button></li>)}</ul>
    </div>}
    <p role="status" className={statusText}>{message}</p>
  </fieldset>
}
