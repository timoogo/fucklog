// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('database during `next build`', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })

  it('creates nothing when the module is imported, and refuses any access during the build', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'fucklog-build-')), 'data')
    vi.stubEnv('FUCKLOG_DATA_DIR', dir)
    vi.stubEnv('NEXT_PHASE', 'phase-production-build')
    vi.resetModules()
    const { default: db } = await import('@/lib/server/db')
    expect(existsSync(dir)).toBe(false)
    expect(() => db.prepare('SELECT 1')).toThrow(/next build/)
    expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([])
  })

  it('opens on first use outside the build', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'fucklog-build-')), 'data')
    vi.stubEnv('FUCKLOG_DATA_DIR', dir)
    vi.resetModules()
    const { default: db } = await import('@/lib/server/db')
    expect(existsSync(dir)).toBe(false)
    expect(db.prepare('SELECT 1 AS one').get()).toEqual({ one: 1 })
    expect(readdirSync(dir)).toContain('fucklog.sqlite')
  })
})
