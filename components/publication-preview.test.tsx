import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { emptyDraft } from '@/lib/declaration'
import { toPublicDossier, type PublishedRow } from '@/lib/dossiers'
import { CaseSummary } from './declaration/case-summary'
import { PublicationPreview } from './publication-preview'

const row: PublishedRow = {
  id: 7, title: 'Ascenseur en panne', description: 'Premier paragraphe.\n\nSecond paragraphe.', organisation: 'Société Hors Catalogue', category: 'Transport', incident_date: '2026-12-11',
  city: 'Clichy', latitude: 48.904497, longitude: 2.321806, published_at: null, keywords: '["ascenseur"]', consequences: '["Perte de temps"]',
}
/** The value shown next to a label of the preview. */
const shown = (label: string) => within(screen.getByRole('region', { name: 'CE QUI SERA PUBLIÉ' })).getByText(label, { selector: 'dt' }).nextElementSibling
function preview(patch: Partial<PublishedRow> = {}, ...rest: [Parameters<typeof toPublicDossier>[1]?, number?, Parameters<typeof toPublicDossier>[3]?]) {
  render(<PublicationPreview published={false} dossier={toPublicDossier({ ...row, ...patch }, rest[0] ?? [], rest[1] ?? 0, rest[2] ?? [])}/>)
}

describe('publication preview', () => {
  it('names the organisation, the place and the published position with its precision', () => {
    preview()
    expect(shown('Organisme')).toHaveTextContent('Société Hors Catalogue')
    expect(shown('Lieu')).toHaveTextContent('Clichy')
    expect(shown('Position sur la carte')).toHaveTextContent('48,9 ; 2,3')
    expect(shown('Position sur la carte')).toHaveTextContent('arrondie à 0,1 degré, soit environ 11 km')
    expect(shown('Mots-clés')).toHaveTextContent('ascenseur')
    expect(shown('Conséquences')).toHaveTextContent('Perte de temps')
    expect(shown('Récit')).toHaveTextContent('Second paragraphe.')
  })

  it('says when no position is published', () => {
    preview({ latitude: null, longitude: null })
    expect(shown('Position sur la carte')).toHaveTextContent('Aucune')
  })

  it('shows an online service by its name', () => {
    preview({ location_type: 'digital', location_name: 'Appli Horizon', city: '', latitude: null, longitude: null })
    expect(shown('Lieu')).toHaveTextContent('En ligne · Appli Horizon')
  })

  it('lists the public steps and evidence, and counts what stays private', () => {
    preview({}, [{ date: '2026-12-12', kind: 'demarche' }], 3, [{ id: 1, kind: 'file', name: 'photo.png', mime: 'image/png', url: '' }])
    expect(shown('Démarches et réponses')).toHaveTextContent('12 décembre 2026 · Démarche ou réclamation')
    expect(shown('Justificatifs')).toHaveTextContent('photo.png')
    expect(shown('Justificatifs')).toHaveTextContent('2 autres restent privés')
  })
})

describe('case summary of a case written by an agent', () => {
  it('shows the organisation missing from the catalogue and the place, instead of « Non renseigné »', () => {
    render(<CaseSummary data={{ draft: { ...emptyDraft, organisation: 'Société Hors Catalogue', city: 'Clichy', latitude: '48.904497', longitude: '2.321806' }, organisation: null, evidence: [] }}/>)
    expect(screen.getByText('Organisme', { selector: 'dt' }).nextElementSibling).toHaveTextContent('Société Hors Catalogue (hors catalogue)')
    expect(screen.getByText('Localisation', { selector: 'dt' }).nextElementSibling).toHaveTextContent('Lieu physique · Clichy (48.904497, 2.321806)')
  })
})
