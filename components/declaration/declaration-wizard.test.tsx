import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDraft, type DeclarationDraft } from '@/lib/declaration'
import type { EvidenceRecord } from '@/lib/server/cases'
import { draftBackupKey } from '@/lib/client/draft-backup'
import { DeclarationWizard } from './declaration-wizard'

const actions = vi.hoisted(() => ({
  saveDraft: vi.fn(), finalizeDeclaration: vi.fn(), submitDeclaration: vi.fn(), findOrganisations: vi.fn(), createProvisionalOrganisation: vi.fn(),
  searchOnX: vi.fn(), changeEvidenceVisibility: vi.fn(), deleteEvidence: vi.fn(), addEvidenceLink: vi.fn(),
}))
vi.mock('@/app/declaration-actions', () => actions)
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))


const organisation = { id: 7, name: 'Régie des transports', status: 'validated' as const, x_handle: 'regie', aliases: [], website: '' }
const complete: DeclarationDraft = {
  ...emptyDraft, organisation_id: 7, organisation: organisation.name, category: 'Transport', incident_date: '2026-03-02',
  location_type: 'physical', city: 'Lyon', title: 'Remboursement promis puis oublié', description: 'Le guichet a promis un remboursement.',
}
const file = (patch: Partial<EvidenceRecord> = {}): EvidenceRecord => ({ id: 1, kind: 'file', name: 'facture.pdf', mime: 'application/pdf', size: 2048, url: '', visibility: 'private', original_id: null, created_at: '', ...patch })

function setup(overrides: Partial<Parameters<typeof DeclarationWizard>[0]> = {}) {
  const user = userEvent.setup()
  render(<DeclarationWizard caseId={12} revision={3} status="draft" initialStep="organisme" draft={emptyDraft} organisation={null} evidence={[]}
    categories={['Transport', 'Banque']} consequences={['Perte financière', 'Perte de temps']} {...overrides}/>)
  const step = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Étapes de la déclaration' })).getByRole('button', { name })
  return { user, step }
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/mes-dossiers/12')
  for (const fn of [...Object.values(actions), ...Object.values(router)]) fn.mockReset()
  actions.saveDraft.mockImplementation(async (_id: number, revision: number | null) => ({ ok: true, revision: (revision ?? 3) + 1 }))
})

describe('navigation between steps', () => {
  it('reaches any step directly, marks it current, keeps it in the address and focuses its heading', async () => {
    const { user, step } = setup()
    await user.click(step(/Récit/))
    expect(step(/Récit/)).toHaveAttribute('aria-current', 'step')
    expect(step(/Organisme/)).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('heading', { level: 2, name: 'Récit' })).toHaveFocus()
    expect(window.location.search).toBe('?etape=recit')
  })

  it('shows the state of each step', async () => {
    const { user, step } = setup({ draft: { ...emptyDraft, title: 'Un titre' } })
    expect(step(/Organisme/)).toHaveTextContent('non commencée')
    expect(step(/Récit/)).toHaveTextContent('en cours')
    await user.click(step(/Validation/))
    expect(step(/Récit/)).toHaveTextContent('à corriger')
  })
})

describe('automatic draft saving', () => {
  it('groups typing into one save, sent when leaving the step, with the revision last seen', async () => {
    const { user, step } = setup({ initialStep: 'recit' })
    await user.type(screen.getByLabelText(/^Titre/), 'Panne')
    expect(actions.saveDraft).not.toHaveBeenCalled()
    await user.click(step(/Preuves/))
    await waitFor(() => expect(actions.saveDraft).toHaveBeenCalledTimes(1))
    expect(actions.saveDraft).toHaveBeenCalledWith(12, 3, expect.objectContaining({ title: 'Panne' }))
    expect(await screen.findByText(/Brouillon enregistré à/)).toBeInTheDocument()
    expect(window.localStorage.getItem(draftBackupKey(12))).toBeNull()
  })

  it('keeps what was typed when a save fails, and offers to retry', async () => {
    actions.saveDraft.mockResolvedValueOnce({ ok: false, code: 'NETWORK', message: 'Connexion au serveur impossible.', details: [] })
    const { user, step } = setup({ initialStep: 'recit' })
    await user.type(screen.getByLabelText(/^Titre/), 'Panne')
    await user.click(step(/Incident/))
    expect(await screen.findByRole('alert')).toHaveTextContent('Votre brouillon n’a pas pu être enregistré.')
    expect(JSON.parse(window.localStorage.getItem(draftBackupKey(12)) ?? '{}').draft.title).toBe('Panne')

    await user.click(screen.getByRole('button', { name: 'Réessayer maintenant' }))
    await waitFor(() => expect(actions.saveDraft).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Enregistrement rétabli : votre brouillon est à jour.')).toBeInTheDocument()
    expect(window.localStorage.getItem(draftBackupKey(12))).toBeNull()
  })

  it('reports a change made elsewhere instead of overwriting it', async () => {
    actions.saveDraft.mockResolvedValueOnce({ ok: false, code: 'CONFLICT', message: 'Le dossier a changé.', details: [] })
    const { user, step } = setup({ initialStep: 'recit' })
    await user.type(screen.getByLabelText(/^Titre/), 'A')
    await user.click(step(/Incident/))
    expect(await screen.findByText(/modifié dans un autre onglet/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Garder ma version' }))
    await waitFor(() => expect(actions.saveDraft).toHaveBeenLastCalledWith(12, null, expect.objectContaining({ title: 'A' })))
  })

  it('offers back, after a reload, changes that never reached the server', async () => {
    window.localStorage.setItem(draftBackupKey(12), JSON.stringify({ revision: 3, savedAt: Date.now(), draft: { ...emptyDraft, title: 'Titre non enregistré' } }))
    const { user } = setup({ initialStep: 'recit' })
    await user.click(screen.getByRole('button', { name: 'Restaurer mes modifications' }))
    expect(screen.getByLabelText(/^Titre/)).toHaveValue('Titre non enregistré')
    expect(screen.queryByRole('button', { name: 'Restaurer mes modifications' })).not.toBeInTheDocument()
  })

  it('can ignore a local copy', async () => {
    window.localStorage.setItem(draftBackupKey(12), JSON.stringify({ revision: 3, savedAt: Date.now(), draft: { ...emptyDraft, title: 'Vieux' } }))
    const { user } = setup({ initialStep: 'recit' })
    await user.click(screen.getByRole('button', { name: 'Ignorer' }))
    expect(screen.getByLabelText(/^Titre/)).toHaveValue('')
    expect(window.localStorage.getItem(draftBackupKey(12))).toBeNull()
  })
})

describe('finalization', () => {
  it('refuses to finalize while required information is missing, and links each gap to its field', async () => {
    const { user } = setup({ initialStep: 'validation' })
    await user.click(screen.getByRole('button', { name: 'Finaliser le dossier' }))
    expect(actions.finalizeDeclaration).not.toHaveBeenCalled()
    expect(screen.getByText('La déclaration ne peut pas encore être finalisée.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Récit : le titre' }))
    expect(screen.getByLabelText(/^Titre/)).toHaveFocus()
    expect(screen.getByText('Indiquez le titre.')).toBeInTheDocument()
  })

  it('creates a private dossier, without publishing or submitting it', async () => {
    actions.finalizeDeclaration.mockResolvedValue({ ok: true, status: 'private', revision: 4 })
    const { user } = setup({ initialStep: 'validation', draft: complete, organisation })
    expect(screen.getByText('Remboursement promis puis oublié')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Finaliser le dossier' }))
    expect(actions.finalizeDeclaration).toHaveBeenCalledWith(12)
    expect(await screen.findByText('Votre dossier est constitué.')).toBeInTheDocument()
    expect(screen.getByText(/rien n’a été envoyé sur X ni à l’organisme/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finaliser le dossier' })).not.toBeInTheDocument()
  })

  it('does not finalize when the last changes could not be saved', async () => {
    actions.saveDraft.mockResolvedValue({ ok: false, code: 'NETWORK', message: 'Hors ligne.', details: [] })
    const { user, step } = setup({ initialStep: 'recit', draft: complete, organisation })
    await user.type(screen.getByLabelText(/^Titre/), '!')
    await user.click(step(/Validation/))
    await user.click(screen.getByRole('button', { name: 'Finaliser le dossier' }))
    expect(await screen.findByText(/n’est pas finalisée/)).toBeInTheDocument()
    expect(actions.finalizeDeclaration).not.toHaveBeenCalled()
  })
})

describe('submission to moderation', () => {
  const submitButton = () => screen.getByRole('button', { name: 'SOUMETTRE À LA MODÉRATION' })
  const constituted = { status: 'private', initialStep: 'recit', draft: complete, organisation } as const
  const stored = () => JSON.parse(window.localStorage.getItem(draftBackupKey(12)) ?? 'null') as { draft: DeclarationDraft } | null

  it('is offered once the dossier is constituted, not on a first draft', () => {
    setup({ ...constituted, status: 'draft' })
    expect(screen.queryByRole('button', { name: 'SOUMETTRE À LA MODÉRATION' })).not.toBeInTheDocument()
  })

  it('saves what was just typed before submitting', async () => {
    actions.submitDeclaration.mockResolvedValue({ ok: true })
    const { user } = setup(constituted)
    await user.type(screen.getByLabelText(/^Titre/), ' corrigé')
    await user.click(submitButton())
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/mes-dossiers/12?soumis=1'))
    expect(actions.saveDraft).toHaveBeenLastCalledWith(12, 3, expect.objectContaining({ title: `${complete.title} corrigé` }))
    expect(actions.saveDraft.mock.invocationCallOrder[0]).toBeLessThan(actions.submitDeclaration.mock.invocationCallOrder[0]!)
    expect(stored()).toBeNull()
  })

  it('also saves a change made while an earlier save was still running', async () => {
    actions.submitDeclaration.mockResolvedValue({ ok: true })
    let finishFirst = () => {}
    actions.saveDraft.mockImplementationOnce(() => new Promise(resolve => { finishFirst = () => resolve({ ok: true, revision: 4 }) }))
    const { user, step } = setup(constituted)
    await user.type(screen.getByLabelText(/^Titre/), ' A')
    await user.click(step(/Récit/))
    await waitFor(() => expect(actions.saveDraft).toHaveBeenCalledTimes(1))
    await user.click(submitButton())
    // The submission waits; nothing can be typed in the meantime.
    expect(actions.submitDeclaration).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Titre/).closest('[inert]')).not.toBeNull()
    await act(async () => finishFirst())
    await waitFor(() => expect(actions.submitDeclaration).toHaveBeenCalledTimes(1))
  })

  it.each([
    ['the server cannot be reached', () => Promise.reject(new Error('offline'))],
    ['the save is refused', async () => ({ ok: false, code: 'VALIDATION_ERROR', message: 'Refusé.', details: [] })],
    ['the dossier changed in another tab', async () => ({ ok: false, code: 'CONFLICT', message: 'Modifié ailleurs.', details: [] })],
  ])('does not submit when %s, and keeps what was typed', async (_case, save) => {
    actions.saveDraft.mockImplementation(save)
    const { user } = setup(constituted)
    await user.type(screen.getByLabelText(/^Titre/), ' corrigé')
    await user.click(submitButton())
    expect(await screen.findByText(/n’a pas été soumis/)).toBeInTheDocument()
    expect(actions.submitDeclaration).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Titre/)).toHaveValue(`${complete.title} corrigé`)
    expect(screen.getByLabelText(/^Titre/).closest('[inert]')).toBeNull()
    expect(stored()?.draft.title).toBe(`${complete.title} corrigé`)
  })

  it('does not submit while a field holds a value that cannot be saved', async () => {
    const { user } = setup({ ...constituted, initialStep: 'incident', draft: { ...complete, latitude: '45.7', longitude: '4.8' } })
    await user.clear(screen.getByLabelText('Latitude'))
    await user.click(submitButton())
    expect(await screen.findByText(/n’a pas été soumis/)).toBeInTheDocument()
    expect(actions.submitDeclaration).not.toHaveBeenCalled()
  })

  it('does not submit while changes found on this device are neither restored nor ignored', async () => {
    window.localStorage.setItem(draftBackupKey(12), JSON.stringify({ revision: 3, savedAt: Date.now(), draft: { ...complete, title: 'Version non enregistrée' } }))
    const { user } = setup(constituted)
    await user.click(submitButton())
    expect(await screen.findByText(/n’a pas été soumis/)).toBeInTheDocument()
    expect(actions.submitDeclaration).not.toHaveBeenCalled()
    expect(stored()?.draft.title).toBe('Version non enregistrée')
  })

  it('shows why the server refused the submission', async () => {
    actions.submitDeclaration.mockResolvedValue({ ok: false, code: 'INCOMPLETE_CASE', message: 'Le dossier est incomplet.', details: [] })
    const { user } = setup(constituted)
    await user.click(submitButton())
    expect(await screen.findByText(/Le dossier est incomplet/)).toBeInTheDocument()
    expect(router.push).not.toHaveBeenCalled()
  })
})

describe('organisation step', () => {
  it('shows an organisation missing from the catalogue, and keeps it when another field is saved', async () => {
    const { user, step } = setup({ draft: { ...complete, organisation: 'Société Hors Catalogue', organisation_id: null } })
    expect(screen.getByText(/« Société Hors Catalogue »/)).toBeInTheDocument()
    await user.click(step(/Récit/))
    await user.type(screen.getByLabelText(/^Titre/), '!')
    await user.click(step(/Preuves/))
    await waitFor(() => expect(actions.saveDraft).toHaveBeenCalledWith(12, 3, expect.objectContaining({ organisation: 'Société Hors Catalogue', organisation_id: '' })))
  })

  it('selects a catalogue organisation found by name or alias', async () => {
    actions.findOrganisations.mockResolvedValue([organisation])
    const { user } = setup()
    await user.type(screen.getByLabelText(/Rechercher l’organisme concerné/), 'régie')
    await user.click(await screen.findByRole('button', { name: /Régie des transports/ }))
    expect(screen.getByRole('heading', { level: 3, name: 'Régie des transports' })).toHaveFocus()
    expect(screen.getByText(/Organisme vérifié/)).toBeInTheDocument()
  })

  it('lets an unknown organisation be created as provisional when X is unavailable, and continue', async () => {
    actions.findOrganisations.mockResolvedValue([])
    actions.searchOnX.mockResolvedValue({ status: 'unavailable', reason: 'not_configured', fallbackUrl: 'https://x.com/search?q=Mutuelle&f=user' })
    actions.createProvisionalOrganisation.mockResolvedValue({ ok: true, created: true, organisation: { id: 9, name: 'Mutuelle Horizon', status: 'provisional', x_handle: '', aliases: [], website: '' } })
    const { user, step } = setup()
    await user.type(screen.getByLabelText(/Rechercher l’organisme concerné/), 'Mutuelle Horizon')
    expect(await screen.findByText('Aucun organisme connu ne correspond.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /sur X/ }))
    expect(await screen.findByText('La recherche sur X est indisponible pour le moment.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Chercher sur x.com/ })).toHaveAttribute('href', 'https://x.com/search?q=Mutuelle&f=user')

    expect(screen.getByLabelText(/Nom de l’organisme/)).toHaveValue('Mutuelle Horizon')
    await user.click(screen.getByRole('button', { name: 'Créer un organisme provisoire et continuer' }))
    expect(actions.createProvisionalOrganisation).toHaveBeenCalledWith('Mutuelle Horizon', '')
    expect(await screen.findByText(/Organisme provisoire, en attente de vérification/)).toBeInTheDocument()
    expect(step(/Organisme/)).toHaveTextContent('complète')
  })

  it('never treats X accounts as official, and only prefills the proposal with one', async () => {
    actions.findOrganisations.mockResolvedValue([])
    actions.searchOnX.mockResolvedValue({ status: 'ok', accounts: [{ handle: 'mutuelle_h', name: 'Mutuelle H', description: '', verified: false }], fallbackUrl: '' })
    const { user } = setup()
    await user.type(screen.getByLabelText(/Rechercher l’organisme concerné/), 'Mutuelle')
    await user.click(await screen.findByRole('button', { name: /sur X/ }))
    expect(await screen.findByText(/Aucun n’est considéré comme officiel/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Utiliser le compte @mutuelle_h pour la proposition' }))
    expect(screen.getByLabelText(/Identifiant X/)).toHaveValue('mutuelle_h')
    expect(actions.createProvisionalOrganisation).not.toHaveBeenCalled()
  })
})

describe('incident step', () => {
  it('asks for a city and coordinates for a physical place', async () => {
    const { user } = setup({ initialStep: 'incident' })
    await user.click(screen.getByLabelText('Lieu physique'))
    expect(screen.getByLabelText(/^Ville/)).toBeInTheDocument()
    expect(screen.getByLabelText('Latitude')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Adresse web/)).not.toBeInTheDocument()
  })

  it('asks for a service name and an optional URL for a digital place, without geolocation', async () => {
    const { user } = setup({ initialStep: 'incident' })
    await user.click(screen.getByLabelText('Service numérique'))
    expect(screen.getByLabelText(/Nom du site, de l’application ou du service/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Adresse web/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Latitude')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^Ville/)).not.toBeInTheDocument()
  })

  it('offers several consequences from the administrable list', async () => {
    const { user, step } = setup({ initialStep: 'incident' })
    await user.click(screen.getByLabelText('Perte financière'))
    await user.click(screen.getByLabelText('Perte de temps'))
    await user.click(step(/Récit/))
    await waitFor(() => expect(actions.saveDraft).toHaveBeenCalledWith(12, 3, expect.objectContaining({ consequences: ['Perte financière', 'Perte de temps'] })))
  })

  it('reports an invalid coordinate next to its field', async () => {
    const { user } = setup({ initialStep: 'incident', draft: { ...emptyDraft, location_type: 'physical' } })
    await user.type(screen.getByLabelText('Latitude'), '123')
    await user.tab()
    expect(screen.getByLabelText('Latitude')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('keywords', () => {
  it('suggests keywords from the narrative without imposing them, and avoids duplicates', async () => {
    const { user } = setup({ initialStep: 'recit', draft: { ...emptyDraft, description: 'Remboursement refusé. Le remboursement promis par le guichet ; guichet fermé.' } })
    expect(screen.queryByRole('list', { name: 'Mots-clés retenus' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ajouter le mot-clé suggéré remboursement' }))
    expect(within(screen.getByRole('list', { name: 'Mots-clés retenus' })).getByText('remboursement')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter le mot-clé suggéré remboursement' })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Nouveau mot-clé'), 'Remboursement{Enter}')
    expect(screen.getByText('« Remboursement » est déjà dans les mots-clés.')).toBeInTheDocument()
  })

  it('edits and removes a keyword, keeping the focus in the editor', async () => {
    const { user } = setup({ initialStep: 'recit', draft: { ...emptyDraft, keywords: ['retard', 'guichet'] } })
    await user.click(screen.getByRole('button', { name: 'Modifier le mot-clé retard' }))
    const input = screen.getByLabelText('Nouveau mot-clé')
    expect(input).toHaveValue('retard')
    expect(input).toHaveFocus()
    await user.clear(input)
    await user.type(input, 'retard de train{Enter}')
    await user.click(screen.getByRole('button', { name: 'Retirer le mot-clé guichet' }))
    const list = screen.getByRole('list', { name: 'Mots-clés retenus' })
    expect(within(list).getAllByRole('listitem').map(li => li.textContent)).toEqual(['retard de train'])
    await waitFor(() => expect(document.activeElement?.closest('fieldset')).toHaveTextContent('Mots-clés'))
  })
})

describe('evidence step', () => {
  it('shows an empty state with the decorative pattern hidden from assistive technologies', () => {
    setup({ initialStep: 'preuves' })
    expect(screen.getByText('Aucun justificatif pour l’instant.')).toBeInTheDocument()
    const pattern = screen.getAllByText(/^preuves( preuves)+$/)
    expect(pattern.length).toBeGreaterThan(0)
    for (const copy of pattern) expect(copy.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('keeps evidence private by default and distinguishes the original from its anonymised version', () => {
    setup({ initialStep: 'preuves', evidence: [file(), file({ id: 2, name: 'facture-anonyme.pdf', original_id: 1 })] })
    const original = screen.getByLabelText('Visibilité de « facture.pdf »')
    expect(original).toHaveValue('private')
    expect(original).toBeDisabled()
    expect(screen.getByText(/c’est sa version anonymisée qui peut être publiée/)).toBeInTheDocument()
    expect(screen.getByText('Version anonymisée de « facture.pdf »')).toBeInTheDocument()
    expect(screen.getByLabelText('Visibilité de « facture-anonyme.pdf »')).toBeEnabled()
  })

  it('makes one item publishable on request only', async () => {
    actions.changeEvidenceVisibility.mockResolvedValue({ ok: true, evidence: file({ visibility: 'public' }) })
    const { user } = setup({ initialStep: 'preuves', evidence: [file()] })
    await user.selectOptions(screen.getByLabelText('Visibilité de « facture.pdf »'), 'public')
    expect(actions.changeEvidenceVisibility).toHaveBeenCalledWith(12, 1, 'public')
    expect(await screen.findByText(/l’original sera publié tel quel/)).toBeInTheDocument()
  })

  it('deletes an item after confirmation, and moves the focus to a remaining control', async () => {
    actions.deleteEvidence.mockResolvedValue({ ok: true, removed: 1 })
    const { user } = setup({ initialStep: 'preuves', evidence: [file()] })
    await user.click(screen.getByRole('button', { name: 'Supprimer facture.pdf' }))
    expect(actions.deleteEvidence).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Oui, supprimer' })).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Oui, supprimer' }))
    expect(actions.deleteEvidence).toHaveBeenCalledWith(12, 1)
    expect(await screen.findByText('Aucun justificatif pour l’instant.')).toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).toHaveAttribute('type', 'file'))
  })

  it('refuses an oversized file before sending it', async () => {
    const { user } = setup({ initialStep: 'preuves' })
    const big = new File([new Uint8Array(6 * 1024 * 1024)], 'scan.pdf', { type: 'application/pdf' })
    await act(() => user.upload(screen.getByLabelText('Choisir des fichiers'), big))
    expect(screen.getByRole('alert')).toHaveTextContent('scan.pdf : 5 Mo maximum')
  })
})
