import 'server-only'

/**
 * Optional search of organisation accounts on X (API v2, GET /2/users/search), never blocking:
 * without X_BEARER_TOKEN, or when X fails or is slow, the caller gets `unavailable` and offers a link to search x.com by hand.
 * Results are suggestions only: an account found on X is never treated as the organisation's official account.
 */

export type XAccount = { handle: string; name: string; description: string; verified: boolean }
export type XSearchResult = { status: 'ok'; accounts: XAccount[] } | { status: 'unavailable'; reason: 'not_configured' | 'error' }

/** Manual fallback: the people search of x.com, in a new tab. */
export const xSearchUrl = (query: string) => `https://x.com/search?${new URLSearchParams({ q: query.trim(), f: 'user' }).toString()}`

/** The endpoint accepts letters, digits, underscores, apostrophes and spaces, 50 characters at most. */
export const xQuery = (query: string) => query.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_' ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50)

type Options = { token?: string; fetchImpl?: typeof fetch; timeoutMs?: number }
type ApiUser = { username?: unknown; name?: unknown; description?: unknown; verified?: unknown }

export async function searchXAccounts(query: string, { token = process.env.X_BEARER_TOKEN, fetchImpl = fetch, timeoutMs = 4000 }: Options = {}): Promise<XSearchResult> {
  if (!token) return { status: 'unavailable', reason: 'not_configured' }
  const q = xQuery(query)
  if (!q) return { status: 'ok', accounts: [] }
  try {
    const url = `https://api.x.com/2/users/search?${new URLSearchParams({ query: q, max_results: '10', 'user.fields': 'description,verified' }).toString()}`
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' })
    if (!response.ok) return { status: 'unavailable', reason: 'error' }
    const body = await response.json() as { data?: ApiUser[] }
    const accounts = (Array.isArray(body.data) ? body.data : []).flatMap(user => typeof user.username === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(user.username)
      ? [{ handle: user.username, name: typeof user.name === 'string' ? user.name.slice(0, 100) : user.username, description: typeof user.description === 'string' ? user.description.slice(0, 280) : '', verified: user.verified === true }]
      : [])
    return { status: 'ok', accounts }
  } catch {
    return { status: 'unavailable', reason: 'error' }
  }
}
