import { execa } from 'execa'

/**
 * The commit date (ISO 8601 with offset) of the last commit that touched `relPath`, run in
 * `themeDir`. Null when the folder is not in git, the file has no commit, or the file has
 * uncommitted changes (a date would not describe what is on disk).
 */
export async function fileCommittedAt(themeDir: string, relPath: string): Promise<string | null> {
  try {
    const status = await execa('git', ['status', '--porcelain', '--', relPath], {
      cwd: themeDir,
      shell: false,
    })
    if (status.stdout.trim() !== '') return null
    const log = await execa('git', ['log', '-1', '--format=%cI', '--', relPath], {
      cwd: themeDir,
      shell: false,
    })
    const date = log.stdout.trim()
    return date === '' ? null : date
  } catch {
    return null
  }
}

/** True when `themeDir` is inside a git work tree. */
export async function isGitRepo(themeDir: string): Promise<boolean> {
  try {
    const result = await execa('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: themeDir,
      shell: false,
    })
    return result.stdout.trim() === 'true'
  } catch {
    return false
  }
}
