// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { searchXAccounts, xQuery, xSearchUrl } from '@/lib/server/x-search'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('searchXAccounts', () => {
  it('is unavailable without a token, without calling X', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    expect(await searchXAccounts('NovaTélécom', { token: '', fetchImpl })).toEqual({ status: 'unavailable', reason: 'not_configured' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns the accounts found, as suggestions, and sends a sanitized query with the token', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({ data: [{ username: 'NovaTelecom', name: 'Nova', description: 'Compte fictif', verified: true }, { username: 'not valid!', name: 'x' }] }))
    expect(await searchXAccounts('Nova Télécom & Co', { token: 'secret', fetchImpl })).toEqual({ status: 'ok', accounts: [{ handle: 'NovaTelecom', name: 'Nova', description: 'Compte fictif', verified: true }] })
    const [url, init] = fetchImpl.mock.calls[0]!
    expect(new URL(String(url)).searchParams.get('query')).toBe('Nova Telecom Co')
    expect(init?.headers).toEqual({ Authorization: 'Bearer secret' })
  })

  it.each([
    ['an error status', () => Promise.resolve(json({ title: 'Unauthorized' }, 401))],
    ['a network failure or a timeout', () => Promise.reject(new DOMException('timeout', 'TimeoutError'))],
    ['a malformed body', () => Promise.resolve(new Response('<html>'))],
  ])('is unavailable on %s, never throwing', async (_, failure) => {
    expect(await searchXAccounts('Nova', { token: 'secret', fetchImpl: vi.fn<typeof fetch>().mockImplementation(failure) })).toEqual({ status: 'unavailable', reason: 'error' })
  })
})

describe('X query helpers', () => {
  it('keeps only characters accepted by X, within 50 characters', () => {
    expect(xQuery('  L’Agence « Été » #1 ')).toBe('L Agence Ete 1')
    expect(xQuery('x'.repeat(80))).toHaveLength(50)
  })
  it('links to the people search of x.com', () => {
    expect(xSearchUrl('Nova Télécom')).toBe('https://x.com/search?q=Nova+T%C3%A9l%C3%A9com&f=user')
  })
})
