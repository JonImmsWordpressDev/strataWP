import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'child_process'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { fileCommittedAt } from '../git'

const dirs: string[] = []
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-git-'))
  dirs.push(d)
  return d
}
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

const git = (cwd: string, args: string[], env: Record<string, string> = {}) =>
  execFileSync('git', args, { cwd, env: { ...process.env, ...env }, stdio: 'pipe' })

describe('fileCommittedAt', () => {
  it('gives the commit date, then null once the file is modified', async () => {
    const dir = tmp()
    git(dir, ['init', '-q'])
    git(dir, ['config', 'user.email', 'a@example.com'])
    git(dir, ['config', 'user.name', 'A'])
    fs.writeFileSync(path.join(dir, 'a.html'), 'one')
    git(dir, ['add', 'a.html'])
    const date = '2026-11-19T10:00:00+00:00'
    git(dir, ['commit', '-q', '-m', 'a'], { GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date })

    const got = await fileCommittedAt(dir, 'a.html')
    expect(got).not.toBeNull()
    expect(Date.parse(got as string)).toBe(Date.parse(date))

    fs.writeFileSync(path.join(dir, 'a.html'), 'two')
    expect(await fileCommittedAt(dir, 'a.html')).toBeNull()
  })

  it('is null for an untracked file and outside a repo', async () => {
    const dir = tmp()
    fs.writeFileSync(path.join(dir, 'a.html'), 'one')
    expect(await fileCommittedAt(dir, 'a.html')).toBeNull()
  })
})
