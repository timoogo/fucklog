// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'fucklog-commit-msg-'))
afterAll(() => rmSync(dir, { recursive: true }))

/** Runs the hook as Git does: with the path of the message file. */
function check(message: string) {
  const file = join(dir, 'COMMIT_EDITMSG')
  writeFileSync(file, message)
  const { status, stderr } = spawnSync('sh', ['.githooks/commit-msg', file], { encoding: 'utf8' })
  return { status, stderr }
}
const body = (line: string) => `feat(cases): add a field\n\nExplain why.\n\nRefs: FL-14\n${line}\n`

describe('commit-msg hook', () => {
  it.each([
    'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>',
    'co-authored-by: Claude <noreply@anthropic.com>',
    'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>',
    'Co-authored-by: Cursor <cursoragent@cursor.com>',
    'Co-authored-by: Codex <noreply@openai.com>',
    'Co-authored-by: aider (some-model) <noreply@aider.chat>',
    'Co-authored-by: devin-ai-integration[bot] <158243242+devin-ai-integration[bot]@users.noreply.github.com>',
    'Co-authored-by: gemini-code-assist[bot] <176961590+gemini-code-assist[bot]@users.noreply.github.com>',
    '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
    'Generated with Claude Code',
    'Claude-Session: https://claude.ai/code/session_123',
  ])('refuses the automatic signature « %s » and shows it', line => {
    const { status, stderr } = check(body(line))
    expect(status).toBe(1)
    expect(stderr).toContain(line)
  })

  it.each([
    'Co-authored-by: Claude Dupont <claude.dupont@example.test>',
    'Co-authored-by: Jean-Claude <12345+jeanclaude@users.noreply.github.com>',
    'Co-authored-by: Ada <ada@example.test>',
    'Signed-off-by: dependabot[bot] <support@github.com>',
    'Document the Claude Code and Copilot configuration of the MCP server.',
    'The button was generated with shadcn and imported nowhere.',
    'Refuse Co-Authored-By: Claude <noreply@anthropic.com> trailers in the hook.',
    'Generated with Claude Code is no longer added to pull requests.',
  ])('accepts « %s »', line => {
    expect(check(body(line))).toEqual({ status: 0, stderr: '' })
  })

  it('ignores the diff that `git commit --verbose` adds below the scissors line', () => {
    const message = `${body('')}# ------------------------ >8 ------------------------\n# Do not modify or remove the line above.\nCo-Authored-By: Claude <noreply@anthropic.com>\n`
    expect(check(message)).toEqual({ status: 0, stderr: '' })
  })
})
