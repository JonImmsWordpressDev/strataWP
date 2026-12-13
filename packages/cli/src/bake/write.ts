import fs from 'fs-extra'
import path from 'path'
import { execa } from 'execa'
import { BakeError } from './errors'

export const STAGING_DIR = '.stratawp-bake-staging'

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

/**
 * The theme-relative path of a template or part. A remote slug is untrusted: anything that is
 * not a plain slug (`../functions`, `a/b`, empty) is refused, so it can never leave
 * `templates/` or `parts/`.
 */
export function themeFilePath(kind: 'template' | 'part', slug: string): string {
  if (!SLUG.test(slug)) {
    throw new BakeError(
      `Refusing the ${kind} slug "${slug}": a slug may only contain letters, numbers, "-" and "_".`
    )
  }
  return `${kind === 'template' ? 'templates' : 'parts'}/${slug}.html`
}

/**
 * The listed paths (relative to `themeDir`) that have uncommitted changes, untracked files
 * included. Empty when the folder is not in git. Works when the theme folder is a subfolder
 * of the repository.
 */
export async function uncommittedFiles(themeDir: string, relPaths: string[]): Promise<string[]> {
  if (relPaths.length === 0) return []
  try {
    const opts = { cwd: themeDir, shell: false } as const
    const prefix = (await execa('git', ['rev-parse', '--show-prefix'], opts)).stdout.trim()
    const status = await execa(
      'git',
      ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...relPaths],
      opts
    )
    const entries = status.stdout.split('\0')
    const changed = new Set<string>()
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]
      if (entry.length < 4) continue
      const code = entry.slice(0, 2)
      let file = entry.slice(3)
      // A rename or copy carries the original path as the next entry.
      if (code.includes('R') || code.includes('C')) i++
      // Porcelain paths are relative to the repository root.
      if (prefix !== '' && file.startsWith(prefix)) file = file.slice(prefix.length)
      changed.add(file)
    }
    return relPaths.filter((p) => changed.has(path.posix.normalize(p.split(path.sep).join('/'))))
  } catch {
    return []
  }
}

export interface FileWrite {
  relPath: string
  content: string
}

/** Test seam for failure injection. */
export interface FsOps {
  rename: typeof fs.rename
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/**
 * Write several files so that either all land or none do. New versions are staged inside the
 * theme folder (same filesystem, so each rename is atomic), existing files are backed up, then
 * the staged files are renamed into place in the given order. On any error every target is
 * restored, new files and the folders created for them are removed, and the staging folder is
 * always deleted.
 */
export async function applyWrites(
  themeDir: string,
  writes: FileWrite[],
  fsOps: FsOps = { rename: fs.rename }
): Promise<void> {
  const root = path.resolve(themeDir)
  const stagingRoot = path.join(root, STAGING_DIR)
  const targets: string[] = []
  for (const w of writes) {
    const abs = path.resolve(root, w.relPath)
    const rel = path.relative(root, abs)
    if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new BakeError(`Refusing to write "${w.relPath}": it is outside the theme folder.`)
    }
    if (rel === STAGING_DIR || rel.startsWith(STAGING_DIR + path.sep)) {
      throw new BakeError(`Refusing to write "${w.relPath}": it is inside the bake staging folder.`)
    }
    if (targets.includes(abs)) {
      throw new BakeError(`Refusing to write "${w.relPath}" twice in one bake.`)
    }
    targets.push(abs)
  }
  if (writes.length === 0) return

  if (await fs.pathExists(stagingRoot)) {
    throw new BakeError(
      `${stagingRoot} already exists, probably left by an interrupted bake. Inspect it, delete it, and run bake again.`
    )
  }

  // Folders that do not exist yet, so a rollback can remove the ones this run creates.
  const missingDirs = new Set<string>()
  for (const abs of targets) {
    let dir = path.dirname(abs)
    while (dir !== root && !(await fs.pathExists(dir))) {
      missingDirs.add(dir)
      dir = path.dirname(dir)
    }
  }
  const existed = await Promise.all(targets.map((t) => fs.pathExists(t)))

  const rel = (abs: string) => path.relative(root, abs)
  try {
    try {
      for (let i = 0; i < writes.length; i++) {
        const staged = path.join(stagingRoot, 'new', rel(targets[i]))
        await fs.mkdir(path.dirname(staged), { recursive: true })
        await fs.writeFile(staged, writes[i].content, 'utf8')
        if (existed[i]) await fs.chmod(staged, (await fs.stat(targets[i])).mode & 0o7777)
      }
      for (let i = 0; i < writes.length; i++) {
        if (!existed[i]) continue
        const backup = path.join(stagingRoot, 'backup', rel(targets[i]))
        await fs.mkdir(path.dirname(backup), { recursive: true })
        await fs.copyFile(targets[i], backup)
      }
      for (let i = 0; i < writes.length; i++) {
        await fs.mkdir(path.dirname(targets[i]), { recursive: true })
        await fsOps.rename(path.join(stagingRoot, 'new', rel(targets[i])), targets[i])
      }
    } catch (err) {
      const rollbackErrors: string[] = []
      for (let i = writes.length - 1; i >= 0; i--) {
        try {
          if (existed[i]) {
            await fs.copyFile(path.join(stagingRoot, 'backup', rel(targets[i])), targets[i])
          } else {
            await fs.remove(targets[i])
          }
        } catch (rollbackErr) {
          rollbackErrors.push(`${rel(targets[i])}: ${message(rollbackErr)}`)
        }
      }
      for (const dir of [...missingDirs].sort((a, b) => b.length - a.length)) {
        try {
          if ((await fs.pathExists(dir)) && (await fs.readdir(dir)).length === 0) {
            await fs.rmdir(dir)
          }
        } catch (rollbackErr) {
          rollbackErrors.push(`${rel(dir)}: ${message(rollbackErr)}`)
        }
      }
      if (rollbackErrors.length === 0) {
        throw new BakeError(`Bake failed and the theme was left unchanged: ${message(err)}`)
      }
      throw new BakeError(
        `Bake failed (${message(err)}) and the rollback was incomplete, so the theme may be partly changed. ` +
          `Restore these from git: ${rollbackErrors.join('; ')}`
      )
    }
  } finally {
    await fs.remove(stagingRoot).catch(() => undefined)
  }
}
