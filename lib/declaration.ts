import { fieldSteps, missingForFinalization, parseDossierInput, steps, textFieldLimits, type StepId, type TextField } from '@/lib/dossiers'

/** État de saisie de la déclaration en étapes, côté navigateur. Logique pure, partagée par l'assistant et ses tests. */

export type DeclarationDraft = Record<TextField, string> & { latitude: string; longitude: string; keywords: string[]; consequences: string[]; organisation_id: number | null }
export const emptyDraft: DeclarationDraft = {
  ...(Object.fromEntries(Object.keys(textFieldLimits).map(key => [key, ''])) as Record<TextField, string>),
  latitude: '', longitude: '', keywords: [], consequences: [], organisation_id: null,
}

export type StepState = 'not_started' | 'in_progress' | 'complete' | 'invalid'
export const stepStateLabels: Record<StepState, string> = { not_started: 'non commencée', in_progress: 'en cours', complete: 'complète', invalid: 'à corriger' }

export type FieldErrors = Partial<Record<string, string>>

/**
 * Valide le brouillon champ par champ : un champ invalide est retiré de la charge utile (et signalé)
 * pour que le reste du brouillon soit tout de même enregistré. Latitude et longitude vont ensemble.
 */
export function savablePayload(draft: DeclarationDraft) {
  const payload: Record<string, string | string[]> = { ...draft, organisation_id: draft.organisation_id === null ? '' : String(draft.organisation_id) }
  const errors: FieldErrors = {}
  for (let attempt = 0; attempt < 30; attempt++) {
    const parsed = parseDossierInput(payload)
    if (parsed.ok || !parsed.field) break
    errors[parsed.field] = parsed.error
    const dropped = parsed.field === 'latitude' || parsed.field === 'longitude' ? ['latitude', 'longitude'] : [parsed.field]
    for (const key of dropped) delete payload[key]
  }
  return { payload, errors }
}

/** Champs saisis à chaque étape, pour savoir si elle est commencée. */
const touched = (draft: DeclarationDraft, step: StepId) => (Object.entries(fieldSteps) as [keyof DeclarationDraft, StepId][])
  .some(([field, s]) => s === step && field in draft && (Array.isArray(draft[field]) ? (draft[field] as string[]).length > 0 : draft[field] !== null && String(draft[field]).trim() !== ''))

type StepContext = { organisationRejected: boolean; evidenceCount: number; showMissing: boolean; finalized: boolean }

/**
 * État de chaque étape : non commencée, en cours, complète, ou à corriger (erreur de format, organisme rejeté,
 * ou champ obligatoire manquant après une tentative de finalisation). Toutes les étapes restent accessibles.
 */
export function stepStates(draft: DeclarationDraft, context: StepContext): Record<StepId, StepState> {
  const missing = missingForFinalization({ ...draft, organisation_id: context.organisationRejected ? null : draft.organisation_id })
  const { errors } = savablePayload(draft)
  const errorSteps = new Set(Object.keys(errors).map(field => fieldSteps[field as keyof typeof fieldSteps]))
  const result = {} as Record<StepId, StepState>
  for (const { id } of steps) {
    if (id === 'preuves') { result[id] = context.evidenceCount > 0 ? 'complete' : 'not_started'; continue }
    if (id === 'validation') continue
    const incomplete = missing.some(m => m.step === id)
    if (errorSteps.has(id) || (id === 'organisme' && context.organisationRejected) || (incomplete && context.showMissing)) result[id] = 'invalid'
    else if (!touched(draft, id)) result[id] = 'not_started'
    else result[id] = incomplete ? 'in_progress' : 'complete'
  }
  const ready = (['organisme', 'incident', 'recit'] as const).every(id => result[id] === 'complete')
  result.validation = context.finalized && ready ? 'complete' : ready ? 'in_progress' : 'not_started'
  return result
}

/** Étape demandée dans l'adresse (`?etape=`), pour reprendre là où l'on était après un rechargement. */
export const parseStep = (value: string | string[] | undefined): StepId => typeof value === 'string' && steps.some(s => s.id === value) ? value as StepId : 'organisme'
