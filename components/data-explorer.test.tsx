import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DataExplorer } from '@/components/data-explorer'
import { dossiers, type Dossier } from '@/lib/demo-data'
import { parseFilters } from '@/lib/observatory'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

beforeAll(() => {
  // Recharts measures its container; jsdom has no layout engine.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
})

const filters = parseFilters({})
const items: Dossier[] = [
  { ...dossiers[0]!, slug: 'a', title: 'Dossier A', organisation: 'Zêta', publicationDate: '2026-10-01', supports: 5 },
  { ...dossiers[0]!, slug: 'b', title: 'Dossier B', organisation: 'Alpha', publicationDate: '2026-11-01', supports: 1 },
  { ...dossiers[0]!, slug: 'c', title: '=HYPERLINK("http://x")', organisation: 'Émile "Co"', publicationDate: '2026-09-01', supports: 9 },
]

const tableTitles = () => within(screen.getByRole('table')).getAllByRole('link').map(link => link.textContent)

describe('DataExplorer table', () => {
  it('lists the most recent dossiers first', () => {
    render(<DataExplorer items={items} filters={filters}/>)
    expect(tableTitles()).toEqual(['Dossier B ↗', 'Dossier A ↗', '=HYPERLINK("http://x") ↗'])
  })

  it('sorts by organisation alphabetically, then reverses on a second activation', async () => {
    const user = userEvent.setup()
    render(<DataExplorer items={items} filters={filters}/>)
    const button = screen.getByRole('button', { name: 'ORGANISATION ↕' })
    await user.click(button)
    expect(tableTitles()).toEqual(['Dossier B ↗', '=HYPERLINK("http://x") ↗', 'Dossier A ↗'])
    await user.click(button)
    expect(tableTitles()).toEqual(['Dossier A ↗', '=HYPERLINK("http://x") ↗', 'Dossier B ↗'])
  })

  it('sorts numeric columns from highest to lowest first, from the keyboard', async () => {
    const user = userEvent.setup()
    render(<DataExplorer items={items} filters={filters}/>)
    screen.getByRole('button', { name: 'SOUTIENS ↕' }).focus()
    await user.keyboard('{Enter}')
    expect(tableTitles()).toEqual(['=HYPERLINK("http://x") ↗', 'Dossier A ↗', 'Dossier B ↗'])
  })
})

describe('DataExplorer CSV export', () => {
  it('exports the selection with quoted cells and neutralised spreadsheet formulas', async () => {
    const user = userEvent.setup()
    let exported: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { exported = blob as Blob; return 'blob:csv' })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    render(<DataExplorer items={items} filters={filters}/>)
    await user.click(screen.getByRole('button', { name: 'EXPORTER EN CSV ↓' }))

    expect(click).toHaveBeenCalledOnce()
    const lines = (await exported!.text()).replace(/^﻿/, '').split('\r\n')
    expect(lines).toHaveLength(items.length + 1)
    expect(lines[0]).toMatch(/^"Titre";"Organisation";/)
    const formulaRow = lines.find(line => line.includes('HYPERLINK'))!
    expect(formulaRow).toMatch(/^"'=HYPERLINK\(""http:\/\/x""\)";"Émile ""Co""";/)
  })
})
