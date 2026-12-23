import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Gives each server test file its own empty database. Import it first, before any server module. */
process.env.FUCKLOG_DATA_DIR = mkdtempSync(join(tmpdir(), 'fucklog-test-'))
