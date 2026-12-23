import { describe, expect, it } from 'vitest'
import { spawnSync } from 'child_process'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { execWithTimeout } from '../utils/exec-timeout'

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'index.js')

describe('execWithTimeout', () => {
  it('returns the output', async () => {
    const { stdout } = await execWithTimeout(process.execPath, ['-e', 'console.log("hi")'], 5000)
    expect(stdout).toBe('hi')
  })

  it('stops a command that takes too long and says so', async () => {
    const hang = execWithTimeout(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], 200)
    await expect(hang).rejects.toMatchObject({ timedOut: true })
  })

  it('keeps the error code of a missing command', async () => {
    await expect(execWithTimeout('stratawp-no-such-command', [], 5000)).rejects.toMatchObject({
      code: 'ENOENT',
    })
  })

  // execa leaves its own timeout running when the command is missing, which kept
  // the CLI open for the full two minutes after it had printed the error.
  it('lets bake:plan exit at once when WP-CLI is missing (built CLI)', async () => {
    const theme = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-exec-'))
    await fs.writeFile(path.join(theme, 'style.css'), '/*\nTheme Name: T\nText Domain: t\n*/')
    await fs.writeJson(path.join(theme, 'theme.json'), { version: 3 })
    await fs.outputFile(path.join(theme, 'templates/index.html'), '')
    await fs.writeJson(path.join(theme, '.stratawp-deploy.json'), {
      version: '1.0',
      environments: { ci: { type: 'local', wpCli: 'stratawp-no-such-command' } },
    })
    const result = spawnSync(process.execPath, [cli, 'bake:plan', 'ci'], {
      cwd: theme,
      encoding: 'utf8',
      timeout: 10_000,
    })
    await fs.remove(theme)
    expect(result.stdout + result.stderr).toContain('was not found for environment "ci"')
    expect(result.error).toBeUndefined()
  }, 15_000)
})
