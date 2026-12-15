// @vitest-environment node
import '@/test/server-env'
import { describe, expect, it } from 'vitest'
import db, { passwordHash } from '@/lib/server/db'
import { createCase, getCase, updateCase } from '@/lib/server/cases'
import { CaseServiceError, type Actor } from '@/lib/server/errors'
import {
  findOrganisationByName, getOrganisation, listOrganizations, mergeOrganisations, proposeOrganisation, rejectOrganisation, saveOrganisation, searchOrganisations,
} from '@/lib/server/organisations'

function newUser(email: string, role: 'user' | 'admin' = 'user'): Actor {
  const { lastInsertRowid } = db.prepare('INSERT INTO users (email,password,role) VALUES (?,?,?)').run(email, passwordHash('password-test-local'), role)
  return { userId: Number(lastInsertRowid), isAdmin: role === 'admin' }
}
const alice = newUser('alice@example.test'), admin = newUser('admin-org@example.test', 'admin')
const code = (run: () => unknown) => { try { run() } catch (error) { if (error instanceof CaseServiceError) return error.code; throw error } return null }

const telecom = saveOrganisation(admin, null, { name: 'Télécom Fictif', aliases: ['TF', 'Telecom F.'], xHandle: '@TelecomFictif', website: 'https://telecom.test', description: '', status: 'validated' })

describe('organisation catalogue', () => {
  it('finds an organisation by name, alias or X handle, ignoring case and accents', () => {
    for (const query of ['telecom', 'tf', 'telecomfictif', '@TELECOMFICTIF']) expect(searchOrganisations(query).map(o => o.id)).toContain(telecom.id)
  })

  it('creates a provisional organisation, or returns the existing one with the same name', () => {
    const proposed = proposeOrganisation(alice, { name: 'Boulangerie Inconnue', xHandle: 'boulangerie_inc' })
    expect(proposed).toMatchObject({ created: true, organisation: { name: 'Boulangerie Inconnue', status: 'provisional', x_handle: 'boulangerie_inc' } })
    expect(proposeOrganisation(alice, { name: 'boulangerie inconnue' })).toMatchObject({ created: false, organisation: { id: proposed.organisation.id } })
    expect(proposeOrganisation(alice, { name: 'tf' })).toMatchObject({ created: false, organisation: { id: telecom.id } })
  })

  it('validates names and X handles', () => {
    expect(code(() => proposeOrganisation(alice, { name: ' ' }))).toBe('VALIDATION_ERROR')
    expect(code(() => proposeOrganisation(alice, { name: 'Org', xHandle: 'pas un compte!' }))).toBe('VALIDATION_ERROR')
  })

  it('reserves catalogue management to administrators', () => {
    expect(code(() => saveOrganisation(alice, null, { name: 'Pirate', aliases: [], xHandle: '', website: '', description: '', status: 'validated' }))).toBe('FORBIDDEN')
    expect(code(() => rejectOrganisation(alice, telecom.id))).toBe('FORBIDDEN')
  })

  it('renames an organisation everywhere its dossiers show it', () => {
    const org = saveOrganisation(admin, null, { name: 'Ancien nom', aliases: [], xHandle: '', website: '', description: '', status: 'validated' })
    const dossier = createCase(alice, { organisation_id: String(org.id) })
    saveOrganisation(admin, org.id, { name: 'Nouveau nom', aliases: [], xHandle: '', website: '', description: '', status: 'validated' })
    expect(getCase(alice, dossier.id).organisation).toBe('Nouveau nom')
  })
})

describe('provisional organisations', () => {
  it('merges a duplicate into the target, keeping its dossiers and its names as aliases', () => {
    const duplicate = proposeOrganisation(alice, { name: 'Telecom Fictif SA', xHandle: 'tfsa' }).organisation
    const dossier = createCase(alice, { organisation_id: String(duplicate.id), title: 'Lié au doublon' })
    mergeOrganisations(admin, duplicate.id, telecom.id)
    expect(getOrganisation(duplicate.id)).toBeNull()
    expect(getCase(alice, dossier.id)).toMatchObject({ organisation_id: telecom.id, organisation: 'Télécom Fictif', title: 'Lié au doublon' })
    expect(getOrganisation(telecom.id)?.aliases).toEqual(expect.arrayContaining(['TF', 'Telecom Fictif SA']))
    expect(findOrganisationByName('telecom fictif sa')?.id).toBe(telecom.id)
  })

  it('refuses to merge an organisation into itself', () => {
    expect(code(() => mergeOrganisations(admin, telecom.id, telecom.id))).toBe('VALIDATION_ERROR')
  })

  it('rejects a suggestion without deleting or unlinking its dossier, and hides it from the catalogue', () => {
    const suggestion = proposeOrganisation(alice, { name: 'Suggestion douteuse' }).organisation
    const dossier = createCase(alice, { organisation_id: String(suggestion.id), title: 'Toujours là' })
    rejectOrganisation(admin, suggestion.id)
    expect(getCase(alice, dossier.id)).toMatchObject({ title: 'Toujours là', organisation_id: suggestion.id })
    expect(searchOrganisations('douteuse')).toEqual([])
    expect(listOrganizations()).not.toContain('Suggestion douteuse')
    expect(code(() => updateCase(alice, createCase(alice, {}).id, { organisation_id: String(suggestion.id) }))).toBe('VALIDATION_ERROR')
  })
})
