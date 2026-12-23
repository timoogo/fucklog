import { describe, expect, it } from 'vitest'
import { caseCreateSchema, operations, toApiEventType, toApiField, toCaseFields, toCaseResource, toEventFields, validate } from '@/lib/agent-api'

const example = {
  title: 'Ascenseur hors service', description: 'Un ascenseur est hors service.', organization: 'Transports fictifs', category: 'Accessibilité PMR', incidentDate: '2026-12-11',
  location: { city: 'Clichy', latitude: 48.904497, longitude: 2.321806 },
  events: [{ type: 'fact', date: '2026-12-11', description: 'Constat de la panne.' }],
}

describe('validate', () => {
  it('accepts the documented example and an empty draft', () => {
    expect(validate(caseCreateSchema, example)).toEqual([])
    expect(validate(caseCreateSchema, {})).toEqual([])
  })

  it('reports every issue with its field path', () => {
    const issues = validate(caseCreateSchema, {
      title: 42, organisation: 'typo', incidentDate: '11/12/2026', location: { latitude: 91, longitude: 'x' },
      events: [{ type: 'rumour', date: '2026-12-11', description: '' }, {}],
    })
    expect(issues).toEqual(expect.arrayContaining([
      { field: 'title', message: 'expected string' },
      { field: 'organisation', message: 'is not a known field' },
      { field: 'incidentDate', message: 'must be a date formatted YYYY-MM-DD' },
      { field: 'location.latitude', message: 'must be at most 90' },
      { field: 'location.longitude', message: 'expected number or null' },
      { field: 'events[0].type', message: 'must be one of: fact, complaint, response, resolution' },
      { field: 'events[0].description', message: 'must not be empty' },
      { field: 'events[1].type', message: 'is required' },
    ]))
  })

  it('rejects non-objects and non-finite numbers', () => {
    expect(validate(caseCreateSchema, [])).toEqual([{ field: '(root)', message: 'expected object' }])
    expect(validate(caseCreateSchema, { location: { latitude: Number.NaN } })).toEqual([{ field: 'location.latitude', message: 'expected number or null' }])
  })
})

describe('operations', () => {
  it('have unique English snake_case names and a permission each', () => {
    const names = operations.map(op => op.name)
    expect(new Set(names).size).toBe(names.length)
    for (const op of operations) expect(op.name).toMatch(/^[a-z]+(_[a-z]+)*$/)
    expect(names).toEqual(expect.arrayContaining(['create_case', 'get_case', 'update_case', 'search_cases', 'submit_case', 'list_evidence', 'add_evidence', 'remove_evidence', 'list_events', 'add_event', 'remove_event', 'list_organizations', 'list_categories']))
  })
  it('declare every path parameter as a required integer input', () => {
    for (const op of operations) for (const [, name] of op.path.matchAll(/\{(\w+)\}/g)) {
      expect(op.input.required).toContain(name)
      expect(op.input.properties?.[name ?? '']?.type).toBe('integer')
    }
  })
})

describe('mapping', () => {
  it('converts API fields to service fields, keeping absent fields absent and null as cleared', () => {
    expect(toCaseFields(example)).toEqual({ title: example.title, description: example.description, organisation: 'Transports fictifs', category: 'Accessibilité PMR', incident_date: '2026-12-11', city: 'Clichy', latitude: '48.904497', longitude: '2.321806' })
    expect(toCaseFields({ title: 'Nouveau' })).toEqual({ title: 'Nouveau' })
    expect(toCaseFields({ incidentDate: null, location: { latitude: null, longitude: null } })).toEqual({ incident_date: '', latitude: '', longitude: '' })
  })

  it('maps event types both ways', () => {
    expect(toEventFields({ type: 'complaint', date: '2026-12-12', description: 'Réclamation.' })).toEqual({ kind: 'demarche', date: '2026-12-12', description: 'Réclamation.' })
    expect(toApiEventType('reponse')).toBe('response')
    expect(toApiEventType('unknown')).toBeNull()
  })

  it('names service fields with their API path', () => {
    expect(toApiField('incident_date')).toBe('incidentDate')
    expect(toApiField('events[2].kind')).toBe('events[2].type')
    expect(toApiField('latitude')).toBe('location.latitude')
    expect(toApiField(undefined)).toBe('(root)')
  })

  it('builds a case resource with missing fields and the personal-space URL', () => {
    const resource = toCaseResource({ id: 12, title: 'Titre', description: '', organisation: 'Org', category: '', incident_date: '', city: '', latitude: null, longitude: null, status: 'draft', moderation_note: '', published_at: null, created_at: '2026-12-14 10:00:00' }, 'http://localhost:3000', ['description', 'category', 'incident_date'])
    expect(resource).toMatchObject({ id: 12, status: 'draft', incidentDate: null, location: { city: null }, missingFields: ['description', 'category', 'incidentDate'], url: 'http://localhost:3000/mes-dossiers/12', publicUrl: null, moderationNote: null })
    expect(Object.keys(resource)).not.toContain('owner_id')
  })
})

describe('documentation examples', () => {
  it('are valid against the published schemas', async () => {
    const { exampleCase, agentExamples } = await import('@/lib/agent-examples')
    expect(validate(caseCreateSchema, exampleCase)).toEqual([])
    const examples = agentExamples('http://127.0.0.1:3000')
    expect(JSON.parse(examples.caseJson)).toEqual(exampleCase)
    expect(JSON.parse(examples.mcpJson).mcpServers.fucklog).toMatchObject({ type: 'http', url: 'http://127.0.0.1:3000/api/mcp' })
    expect(examples.curl.map(e => e.command).join('\n')).not.toMatch(/fl_[A-Za-z0-9_-]{20}/)
  })
})
