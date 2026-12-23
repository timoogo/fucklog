import { describe, expect, it } from 'vitest'
import { emptyDraft, savablePayload, stepStates, type DeclarationDraft } from '@/lib/declaration'

const complete: DeclarationDraft = {
  ...emptyDraft, organisation_id: 3, category: 'Transports', incident_date: '2026-12-01', location_type: 'physical', city: 'Lyon', title: 'Titre', description: 'Faits.',
}
const states = (draft: DeclarationDraft, options: Partial<Parameters<typeof stepStates>[1]> = {}) =>
  stepStates(draft, { organisationRejected: false, evidenceCount: 0, showMissing: false, finalized: false, ...options })

describe('stepStates', () => {
  it('marks every step not started on an empty draft', () => {
    expect(states(emptyDraft)).toEqual({ organisme: 'not_started', incident: 'not_started', recit: 'not_started', preuves: 'not_started', validation: 'not_started' })
  })

  it('marks a step in progress when started but incomplete, and complete when its required fields are filled', () => {
    const result = states({ ...emptyDraft, organisation_id: 3, category: 'Transports', title: 'Titre', description: 'Faits.' })
    expect(result).toMatchObject({ organisme: 'complete', incident: 'in_progress', recit: 'complete' })
  })

  it('marks steps with missing fields invalid once finalization was attempted', () => {
    expect(states({ ...emptyDraft, title: 'Titre' }, { showMissing: true })).toMatchObject({ organisme: 'invalid', incident: 'invalid', recit: 'invalid', preuves: 'not_started' })
  })

  it('marks a step invalid when one of its fields has a format error, even before finalization', () => {
    expect(states({ ...complete, location_type: 'digital', location_name: 'Appli', location_url: 'ftp://exemple' })).toMatchObject({ incident: 'invalid', recit: 'complete' })
  })

  it('marks the organisation step invalid when the chosen organisation was rejected', () => {
    expect(states(complete, { organisationRejected: true })).toMatchObject({ organisme: 'invalid', validation: 'not_started' })
  })

  it('completes the evidence step with at least one item, and the validation step only once finalized', () => {
    expect(states(complete, { evidenceCount: 2 })).toMatchObject({ preuves: 'complete', validation: 'in_progress' })
    expect(states(complete, { finalized: true })).toMatchObject({ validation: 'complete' })
  })
})

describe('savablePayload', () => {
  it('sends every field of a valid draft', () => {
    const { payload, errors } = savablePayload(complete)
    expect(errors).toEqual({})
    expect(payload).toMatchObject({ organisation_id: '3', title: 'Titre', city: 'Lyon', keywords: [] })
  })

  it('leaves out invalid fields, so the rest of the draft is still saved, and reports them', () => {
    const { payload, errors } = savablePayload({ ...complete, incident_date: '2026-02-31', location_url: 'pas une url', latitude: '48' })
    expect(Object.keys(errors).sort()).toEqual(['incident_date', 'latitude', 'location_url'])
    expect(payload).not.toHaveProperty('incident_date')
    expect(payload).not.toHaveProperty('latitude')
    expect(payload).not.toHaveProperty('longitude')
    expect(payload).toMatchObject({ title: 'Titre', city: 'Lyon' })
  })
})
