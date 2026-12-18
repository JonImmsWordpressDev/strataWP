import { execFile } from 'node:child_process'

/**
 * Author written into a scaffolded theme when none was given and git has no
 * `user.name`: a neutral placeholder, never the name of whoever wrote the
 * template.
 */
export const AUTHOR_PLACEHOLDER = 'Your Name'

/** readme.txt `Contributors` placeholder, a WordPress.org username shape. */
export const CONTRIBUTOR_PLACEHOLDER = 'yourname'

/**
 * `git config user.name`, trimmed, or `''` when git is missing, the key is not
 * set or it is blank. Never throws.
 */
export function gitUserName(cwd: string = process.cwd()): Promise<string> {
  return new Promise((resolve) => {
    execFile('git', ['config', '--get', 'user.name'], { cwd, timeout: 5000 }, (error, stdout) => {
      resolve(error ? '' : String(stdout).trim())
    })
  })
}

/** The author to write into theme files: the given name, or the placeholder when it is blank. */
export function authorOrPlaceholder(author: string | undefined): string {
  return author?.trim() || AUTHOR_PLACEHOLDER
}

/**
 * A WordPress.org-style username from an author name (lowercase ASCII letters,
 * digits and `-`), or the placeholder when nothing usable remains.
 */
export function contributorSlug(author: string | undefined): string {
  const slug = (author ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '')
  return slug || CONTRIBUTOR_PLACEHOLDER
}
