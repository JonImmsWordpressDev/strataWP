import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { THEME_GITIGNORE, writeThemeGitignore } from '../theme-gitignore'

let dir: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-gitignore-'))
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

/** The paths git would ignore, asked of git itself. */
function ignored(paths: string[]): string[] {
  for (const p of paths) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true })
    fs.writeFileSync(path.join(dir, p), '')
  }
  let out = ''
  try {
    out = execFileSync('git', ['check-ignore', ...paths], { cwd: dir, encoding: 'utf8' })
  } catch (error) {
    // Exit code 1 means none of the paths are ignored.
    out = (error as { stdout?: string }).stdout ?? ''
  }
  return out.split('\n').filter(Boolean)
}

describe('theme .gitignore', () => {
  it('ignores secrets, dumps, backups and build output but keeps the vendored core', async () => {
    execFileSync('git', ['init', '-q'], { cwd: dir })
    await writeThemeGitignore(dir)

    const secretAndBuild = [
      '.env',
      '.env.local',
      '.stratawp-deploy.json',
      '.stratawp-sync.json',
      '.stratawp-snapshots/production.sql.gz',
      '.stratawp-backups/backup.tar.gz',
      'node_modules/x/index.js',
      'dist/main.js',
      'bundle/theme/style.css',
      'my-theme.zip',
      'vendor/autoload.php',
      'vendor/composer/installed.json',
      'vendor/stratawp/other/file.php',
      '.DS_Store',
      'test-results/.last-run.json',
      'playwright-report/index.html',
    ]
    const kept = [
      '.env.example',
      '.stratawp-bake.json',
      'vendor/stratawp/core/autoload.php',
      'vendor/stratawp/core/src/Theme.php',
      'src/js/main.ts',
      'theme.json',
      // Committed with the theme.
      '.wp-env.json',
      'HANDOFF.md',
      '.ai/site-seed.sh',
    ]

    expect(ignored(secretAndBuild).sort()).toEqual([...secretAndBuild].sort())
    expect(ignored(kept)).toEqual([])
  })

  it('keeps an existing .gitignore', async () => {
    fs.writeFileSync(path.join(dir, '.gitignore'), 'custom\n')
    await writeThemeGitignore(dir)
    expect(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8')).toBe('custom\n')
  })

  it('writes the template text', async () => {
    await writeThemeGitignore(dir)
    expect(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8')).toBe(THEME_GITIGNORE)
  })
})
