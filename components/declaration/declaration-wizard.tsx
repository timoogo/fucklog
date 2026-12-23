'use client'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Circle, CircleDashed } from 'lucide-react'
import { finalizeDeclaration, saveDraft, submitDeclaration, type OrganisationOption } from '@/app/declaration-actions'
import { emptyDraft, savablePayload, stepStateLabels, stepStates, type DeclarationDraft, type FieldErrors, type StepState } from '@/lib/declaration'
import { fieldSteps, missingForFinalization, missingForSubmission, steps, type DossierStatus, type StepId } from '@/lib/dossiers'
import type { EvidenceRecord } from '@/lib/server/cases'
import { draftBackup, draftBackupKey } from '@/lib/client/draft-backup'
import { Banner } from '@/components/ui/banner'
import { Toaster, useToasts } from '@/components/ui/toaster'
import { WordRepeat } from '@/components/word-repeat'
import { CaseSummary } from './case-summary'
import { EvidenceStep } from './evidence-step'
import { fieldId } from './field'
import { IncidentStep } from './incident-step'
import { NarrativeStep } from './narrative-step'
import { OrganisationStep } from './organisation-step'
import { SubmissionSection } from './submission-section'
import { useAutosave, type DraftBackup, type SaveState } from './use-autosave'
import { cn } from '@/lib/utils'
import { button, buttonSecondary, focusRing, focusableHeading, hint, kicker, link, linkButton } from './styles'

const pagerButton = 'only:ml-auto small:flex-auto'

export type WizardProps = {
  caseId: number; revision: number; status: DossierStatus; initialStep: StepId
  draft: DeclarationDraft; organisation: OrganisationOption | null; evidence: EvidenceRecord[]
  categories: string[]; consequences: string[]
  /** Rest of the case page, shown between the steps and the submission. */
  children?: ReactNode
}

const stateIcons: Record<StepState, typeof Circle> = { not_started: Circle, in_progress: CircleDashed, complete: CheckCircle2, invalid: AlertCircle }
const sameDraft = (a: DeclarationDraft, b: DeclarationDraft) => (Object.keys(emptyDraft) as (keyof DeclarationDraft)[]).every(key => JSON.stringify(a[key]) === JSON.stringify(b[key]))
function readBackup(raw: string | null): DraftBackup | null {
  try { const value = raw ? JSON.parse(raw) as DraftBackup : null; return value && typeof value.draft === 'object' ? { ...value, draft: { ...emptyDraft, ...value.draft } } : null } catch { return null }
}
const time = (date: Date) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(date)

function SaveIndicator({ state }: { state: SaveState }) {
  const text = state.kind === 'pending' ? 'Modifications en attente…' : state.kind === 'saving' ? 'Enregistrement…'
    : state.kind === 'error' ? 'Échec de l’enregistrement' : state.kind === 'conflict' ? 'Modifié ailleurs'
    : state.savedAt ? `Brouillon enregistré à ${time(state.savedAt)}` : 'Enregistrement automatique'
  const failed = state.kind === 'error' || state.kind === 'conflict'
  return <p className={cn('m-0 inline-flex items-center gap-2 text-[.85rem] text-muted-foreground', failed && 'font-bold text-primary')}><span className={cn('size-[.6rem] rounded-full border-2 border-foreground bg-background', state.kind === 'saved' && 'bg-foreground', (state.kind === 'saving' || state.kind === 'pending') && 'bg-muted', failed && 'border-primary bg-primary')} aria-hidden="true"/>{text}</p>
}

/**
 * Déclaration d'un dossier en cinq étapes librement accessibles. Chaque modification est enregistrée automatiquement
 * en brouillon (et copiée localement en attendant), l'étape courante est conservée dans l'adresse, et la finalisation
 * crée un dossier privé : ni publication, ni message sur X, ni réclamation auprès de l'organisme.
 * La soumission à la modération se fait ici aussi : elle attend que la dernière saisie soit enregistrée.
 */
export function DeclarationWizard(props: WizardProps) {
  const { caseId } = props
  const router = useRouter()
  const [draft, setDraft] = useState(props.draft)
  const [organisation, setOrganisation] = useState(props.organisation)
  const [evidence, setEvidence] = useState(props.evidence)
  const [status, setStatus] = useState(props.status)
  const [step, setStep] = useState<StepId>(props.initialStep)
  const [showMissing, setShowMissing] = useState(false)
  const [blurred, setBlurred] = useState<Set<string>>(() => new Set())
  const [finalizing, setFinalizing] = useState(false)
  const [finalizeError, setFinalizeError] = useState('')
  const [justFinalized, setJustFinalized] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [backupDismissed, setBackupDismissed] = useState(false)
  const { toasts, notify, dismiss } = useToasts()
  const onRecover = useCallback(() => notify('Enregistrement rétabli : votre brouillon est à jour.'), [notify])
  const autosave = useAutosave({ caseId, revision: props.revision, save: saveDraft, onRecover })
  const heading = useRef<HTMLHeadingElement>(null), summary = useRef<HTMLDivElement>(null)
  const focusNext = useRef<string | null>(null)

  // Unsaved changes kept in this browser (failed save, closed tab): offered back, never applied silently.
  const backupRaw = useSyncExternalStore(draftBackup.subscribe, () => draftBackup.read(draftBackupKey(caseId)), () => null)
  const backup = useMemo(() => readBackup(backupRaw), [backupRaw])
  const offerBackup = !backupDismissed && backup !== null && !sameDraft(backup.draft, draft) && autosave.state.kind === 'idle'

  const update = (patch: Partial<DeclarationDraft>) => {
    const next = { ...draft, ...patch }
    setDraft(next)
    autosave.changed(next)
  }

  const states = stepStates(draft, { organisationRejected: organisation?.status === 'rejected', evidenceCount: evidence.length, showMissing, finalized: status !== 'draft' })
  const formatErrors = savablePayload(draft).errors
  const missing = missingForFinalization({ ...draft, organisation_id: organisation?.status === 'rejected' ? null : draft.organisation_id })
  const errors: FieldErrors = {}
  for (const [field, message] of Object.entries(formatErrors)) if (blurred.has(field) || showMissing) errors[field] = message
  if (showMissing) for (const m of missing) errors[m.field] ??= `Indiquez ${m.label}.`
  if (organisation?.status === 'rejected') errors.organisation_id = 'Cet organisme a été rejeté : choisissez-en un autre.'

  useEffect(() => {
    // After a step change, focus goes to the new step's heading, or to the field an error link pointed to.
    const target = focusNext.current
    focusNext.current = null
    if (target === 'heading') heading.current?.focus()
    else if (target === 'summary') summary.current?.focus()
    else if (target) document.getElementById(target)?.focus()
  })

  function go(next: StepId, focus: string = 'heading') {
    void autosave.flush()
    focusNext.current = focus
    setStep(next)
    const url = new URL(window.location.href)
    url.searchParams.set('etape', next)
    window.history.replaceState(window.history.state, '', url)
    if (next === 'validation') setShowMissing(true)
  }
  const index = steps.findIndex(s => s.id === step)

  async function finalize() {
    setFinalizeError('')
    setShowMissing(true)
    if (missing.length || Object.keys(formatErrors).length) { focusNext.current = 'summary'; setFinalizeError('missing'); return }
    setFinalizing(true)
    const saved = await autosave.flush()
    const result = saved ? await finalizeDeclaration(caseId).catch(() => null) : null
    setFinalizing(false)
    if (!saved) { setFinalizeError('Le brouillon n’a pas pu être enregistré : la déclaration n’est pas finalisée. Réessayez dans un instant.'); return }
    if (!result || !result.ok) { setFinalizeError(result?.message ?? 'Le serveur ne répond pas : la déclaration n’est pas finalisée. Réessayez.'); return }
    autosave.setRevision(result.revision)
    setStatus(result.status)
    setJustFinalized(true)
    focusNext.current = 'summary'
    notify('Dossier constitué. Il reste privé.')
    router.refresh()
  }

  async function submit() {
    setSubmitError('')
    if (offerBackup) { setSubmitError('Des modifications non enregistrées ont été retrouvées sur cet appareil : restaurez-les ou ignorez-les d’abord, en haut de la déclaration.'); return }
    if (Object.keys(formatErrors).length) { setShowMissing(true); setSubmitError(`Une saisie ne peut pas être enregistrée. ${Object.values(formatErrors).join(' ')}`); return }
    // The steps are inert until the answer comes: nothing can be typed that the submission would leave behind.
    setSubmitting(true)
    const saved = await autosave.settle()
    const result = saved ? await submitDeclaration(caseId).catch(() => null) : null
    if (result?.ok) { router.push(`/mes-dossiers/${caseId}?soumis=1`); return }
    setSubmitting(false)
    setSubmitError(!saved ? 'Vos dernières modifications n’ont pas pu être enregistrées. Elles sont conservées sur cet appareil : réessayez dans un instant.' : result?.message ?? 'Le serveur ne répond pas. Réessayez.')
  }

  function restoreBackup() {
    if (!backup) return
    setDraft(backup.draft)
    autosave.changed(backup.draft)
    notify('Vos modifications non enregistrées ont été restaurées.', 'info')
  }

  const stepHeading = steps[index]?.label ?? ''
  return <><div className="my-8 [--focus-ring:var(--color-primary)]" inert={submitting} onBlur={e => { const name = e.target.id.replace(/^decl-/, '').replace(/-/g, '_'); if (e.target.id.startsWith('decl-') && !blurred.has(name)) setBlurred(new Set(blurred).add(name)) }}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b-2 border-foreground pb-[.6rem]">
      <p className={kicker}>DÉCLARATION · {status === 'draft' ? 'BROUILLON PRIVÉ' : status === 'rejected' ? 'DOSSIER À CORRIGER' : 'DOSSIER PRIVÉ'}</p>
      <SaveIndicator state={autosave.state}/>
    </div>

    {autosave.state.kind === 'error' && <Banner tone="error" live title="Votre brouillon n’a pas pu être enregistré." actions={<button type="button" className={buttonSecondary} onClick={() => void autosave.flush()}>Réessayer maintenant</button>}>
      <p>{autosave.state.message} Vos saisies sont conservées sur cet appareil et seront envoyées dès que possible.</p></Banner>}
    {autosave.state.kind === 'conflict' && <Banner tone="error" live title="Ce brouillon a été modifié dans un autre onglet ou sur un autre appareil." actions={<>
      <button type="button" className={buttonSecondary} onClick={() => window.location.reload()}>Recharger la version enregistrée</button>
      <button type="button" className={buttonSecondary} onClick={() => void autosave.flush(true)}>Garder ma version</button></>}>
      <p>Rien n’a été écrasé. Recharger vous proposera de restaurer vos saisies de cet onglet.</p></Banner>}
    {offerBackup && <Banner tone="info" title="Des modifications non enregistrées ont été retrouvées sur cet appareil." actions={<>
      <button type="button" className={buttonSecondary} onClick={restoreBackup}>Restaurer mes modifications</button>
      <button type="button" className={buttonSecondary} onClick={() => { setBackupDismissed(true); draftBackup.clear(draftBackupKey(caseId)) }}>Ignorer</button></>}>
      <p>Saisies du {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(backup.savedAt))}.{backup.revision !== props.revision && ' La version enregistrée a changé depuis : vérifiez avant de restaurer.'}</p></Banner>}

    <div>
      <nav aria-label="Étapes de la déclaration">
        <ol className="mb-6 grid grid-cols-5 gap-[.4rem] small:grid-cols-1">{steps.map((s, i) => {
          const Icon = stateIcons[states[s.id]], current = s.id === step, invalid = states[s.id] === 'invalid'
          return <li key={s.id} className="m-0"><button type="button" onClick={() => go(s.id)} aria-current={current ? 'step' : undefined} className={cn('group m-0 grid h-full w-full cursor-pointer justify-items-start gap-[.15rem] border-2 border-foreground bg-background px-[.7rem] py-[.6rem] text-left font-bold text-foreground disabled:cursor-not-allowed disabled:opacity-60 small:grid-cols-[auto_1fr_auto] small:items-center small:gap-[.6rem]', focusRing, current && 'bg-foreground text-background', invalid && 'border-primary')}>
            <span className="font-mono text-[.8rem]">{i + 1}</span><span className="leading-[1.15] font-extrabold group-hover:underline group-hover:underline-offset-3">{s.label}</span>
            <span className={cn('inline-flex items-center gap-1 text-[.78rem] font-semibold', current ? 'text-background' : invalid ? 'text-primary' : 'text-muted-foreground')}><Icon size={14} aria-hidden="true"/> {stepStateLabels[states[s.id]]}</span>
          </button></li>
        })}</ol>
      </nav>

      <section className="border-2 border-foreground bg-white p-[clamp(1rem,3vw,2rem)] motion-safe:animate-step-enter" key={step} aria-labelledby="etape-titre">
        <p className={kicker}>ÉTAPE {index + 1} SUR {steps.length}</p>
        <h2 id="etape-titre" ref={heading} tabIndex={-1} className={cn('mt-1 mb-5 text-[1.75rem] font-extrabold', focusableHeading)}>{stepHeading}</h2>

        {step === 'organisme' && <OrganisationStep organisation={organisation} unlistedName={draft.organisation} error={errors.organisation_id} notify={notify} onSelect={o => { setOrganisation(o); update({ organisation_id: o.id, organisation: o.name }) }}/>}
        {step === 'incident' && <IncidentStep draft={draft} update={update} errors={errors} categories={props.categories} consequences={props.consequences}/>}
        {step === 'recit' && <NarrativeStep draft={draft} update={update} errors={errors}/>}
        {step === 'preuves' && <EvidenceStep caseId={caseId} evidence={evidence} setEvidence={setEvidence} notify={notify}/>}
        {step === 'validation' && <div className="grid gap-4">
          <div ref={summary} tabIndex={-1} className={focusableHeading}>
            {justFinalized ? <Banner tone="success" title="Votre dossier est constitué.">
              <WordRepeat rows={1} speed={50} className="-mt-1 mb-1 text-[length:2rem] text-muted"/>
              <p>Il reste <strong>privé</strong> : rien n’a été publié, rien n’a été envoyé sur X ni à l’organisme. Vous pouvez encore le modifier, compléter sa chronologie puis, quand vous le déciderez, le soumettre à la modération.</p>
              <p><a className={link} href="#suite-du-dossier">Voir la suite du dossier ↓</a></p>
            </Banner> : missing.length > 0 || Object.keys(formatErrors).length > 0 ? <Banner tone={finalizeError === 'missing' ? 'error' : 'info'} live={finalizeError === 'missing'} title={finalizeError === 'missing' ? 'La déclaration ne peut pas encore être finalisée.' : 'Informations manquantes'}>
              <ul className="mt-1 mb-0 pl-[1.2rem]">{[...missing.map(m => ({ field: m.field, step: m.step, text: `${steps.find(s => s.id === m.step)?.label} : ${m.label}` })),
                ...Object.entries(formatErrors).map(([field, message]) => ({ field, step: fieldSteps[field as keyof typeof fieldSteps] ?? 'recit', text: message ?? '' }))].map(m =>
                <li key={m.field} className="my-[.3rem]"><button type="button" className={linkButton} onClick={() => go(m.step, fieldId(m.field))}>{m.text}</button></li>)}</ul>
            </Banner> : status === 'draft' ? <Banner tone="info" title="Tout est prêt.">Relisez le récapitulatif puis finalisez : le dossier sera créé en privé.</Banner>
              : <Banner tone="info" title="Ce dossier est constitué et privé.">Vos modifications sont enregistrées automatiquement.</Banner>}
          </div>
          <CaseSummary data={{ draft, organisation, evidence }} renderEdit={(target, label) => <button type="button" className={linkButton} onClick={() => go(target)} aria-label={`Modifier : ${label}`}>Modifier</button>}/>
          {finalizeError && finalizeError !== 'missing' && <Banner tone="error" live title="Finalisation impossible">{finalizeError}</Banner>}
          {status === 'draft' && <div className="grid justify-items-start gap-3 border-t-2 border-foreground pt-4">
            <p className={hint}>Finaliser crée un dossier privé. Cela ne publie rien, n’envoie rien sur X et ne contacte pas l’organisme : ces actions viendront plus tard, si vous le décidez.</p>
            <button type="button" className={button} onClick={finalize} disabled={finalizing}>{finalizing ? 'Finalisation…' : 'Finaliser le dossier'}</button>
          </div>}
        </div>}

        <div className="mt-8 flex flex-wrap justify-between gap-3 border-t-2 border-foreground pt-4">
          {index > 0 && <button type="button" className={cn(buttonSecondary, pagerButton)} onClick={() => go(steps[index - 1]!.id)}><ArrowLeft size={16} aria-hidden="true"/> {steps[index - 1]!.label}</button>}
          {index < steps.length - 1 && <button type="button" className={cn(button, pagerButton)} onClick={() => go(steps[index + 1]!.id)}>{steps[index + 1]!.label} <ArrowRight size={16} aria-hidden="true"/></button>}
        </div>
      </section>
    </div>
    <Toaster toasts={toasts} onDismiss={dismiss}/>
  </div>
  {props.children}
  {status !== 'draft' && <SubmissionSection missing={missingForSubmission(draft, organisation?.status === 'rejected')} pending={submitting} error={submitError} onSubmit={submit}/>}
  </>
}
