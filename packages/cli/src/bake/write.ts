import fs from 'fs-extra'
import path from 'path'
import { execa } from 'execa'
import { BakeError } from './errors'
import type { FileKind } from './types'

export const STAGING_DIR = '.stratawp-bake-staging'

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

const FOLDERS: Record<FileKind, string> = {
  template: 'templates',
  part: 'parts',
  pattern: 'patterns',
}

/**
 * The theme-relative path of a template, part or synced pattern. A remote slug is untrusted:
 * anything that is not a plain slug (`../functions`, `a/b`, empty) is refused, so it can never
 * leave `templates/`, `parts/` or `patterns/`.
 */
export function themeFilePath(kind: FileKind, slug: string): string {
  if (!SLUG.test(slug)) {
    throw new BakeError(
      `Refusing the ${kind} slug "${slug}": a slug may only contain letters, numbers, "-" and "_".`
    )
  }
  return `${FOLDERS[kind]}/${slug}.${kind === 'pattern' ? 'php' : 'html'}`
}

/**
 * The listed paths (relative to `themeDir`) that have uncommitted changes, untracked files
 * included. Empty when the folder is not in git or git is not installed. Any other git
 * failure (a corrupt index, say) throws, because a check that fails open would let bake
 * overwrite uncommitted work. Works when the theme folder is a subfolder of the repository.
 */
export async function uncommittedFiles(themeDir: string, relPaths: string[]): Promise<string[]> {
  if (relPaths.length === 0) return []
  const opts = {
    cwd: themeDir,
    shell: false,
    env: { GIT_LITERAL_PATHSPECS: '1' },
  } as const
  try {
    const inside = await execa('git', ['rev-parse', '--is-inside-work-tree'], opts)
    if (inside.stdout.trim() !== 'true') return []
  } catch (err) {
    const e = err as { code?: string; stderr?: string }
    if (e.code === 'ENOENT') return []
    if (/not a git repository/i.test(e.stderr ?? '')) return []
    throw new BakeError(
      `Could not check ${themeDir} for uncommitted changes: ${message(err)}. Fix git, or pass --force to skip the check.`
    )
  }
  try {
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
  } catch (err) {
    throw new BakeError(
      `Could not check ${themeDir} for uncommitted changes: ${message(err)}. Fix git, or pass --force to skip the check.`
    )
  }
}

export interface FileWrite {
  relPath: string
  /** A string is written as UTF-8, a Buffer as raw bytes (font files). */
  content: string | Buffer
}

/** Test seam for failure injection. */
export interface FsOps {
  rename: typeof fs.rename
  copyFile: typeof fs.copyFile
  writeFile: typeof fs.writeFile
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

const inside = (root: string, abs: string) => {
  const r = path.relative(root, abs)
  return r !== '' && !r.startsWith('..') && !path.isAbsolute(r)
}

/** The real path of the nearest ancestor of `abs` (or `abs` itself) that exists. */
async function nearestRealPath(abs: string): Promise<string> {
  let cur = abs
  while (!(await fs.pathExists(cur))) cur = path.dirname(cur)
  return fs.realpath(cur)
}

/**
 * Write several files so that either all land or none do. New versions are staged inside the
 * theme folder (same filesystem, so each rename is atomic), existing files are backed up, then
 * the staged files are renamed into place in the given order. On any error, only the targets
 * already renamed into place are restored (by renaming their backup back) or removed, and the
 * folders created for new files are removed. The staging folder is deleted unless the rollback
 * was incomplete, in which case its `backup/` holds the originals.
 */
export async function applyWrites(
  themeDir: string,
  writes: FileWrite[],
  fsOps: FsOps = { rename: fs.rename, copyFile: fs.copyFile, writeFile: fs.writeFile }
): Promise<void> {
  const root = path.resolve(themeDir)
  const stagingRoot = path.join(root, STAGING_DIR)
  const targets: string[] = []
  for (const w of writes) {
    const abs = path.resolve(root, w.relPath)
    if (!inside(root, abs)) {
      throw new BakeError(`Refusing to write "${w.relPath}": it is outside the theme folder.`)
    }
    const rel = path.relative(root, abs).toLowerCase()
    if (rel === STAGING_DIR || rel.startsWith(STAGING_DIR + path.sep)) {
      throw new BakeError(`Refusing to write "${w.relPath}": it is inside the bake staging folder.`)
    }
    if (targets.includes(abs)) {
      throw new BakeError(`Refusing to write "${w.relPath}" twice in one bake.`)
    }
    targets.push(abs)
  }
  if (writes.length === 0) return

  // Symlinks: compare real paths, so a linked folder or file cannot lead outside the theme.
  const realRoot = await fs.realpath(root)
  for (let i = 0; i < targets.length; i++) {
    const lst = await fs.lstat(targets[i]).catch(() => null)
    if (lst?.isSymbolicLink()) {
      throw new BakeError(`Refusing to write "${writes[i].relPath}": it is a symlink.`)
    }
    // A linked folder between the theme root and the target (assets, assets/fonts, parts) is
    // refused even when it points back inside the theme.
    let dir = path.dirname(targets[i])
    while (dir !== root) {
      const dl = await fs.lstat(dir).catch(() => null)
      if (dl?.isSymbolicLink()) {
        throw new BakeError(
          `Refusing to write "${writes[i].relPath}": ${path.relative(root, dir)} is a symlink.`
        )
      }
      dir = path.dirname(dir)
    }
    const realAncestor = await nearestRealPath(targets[i])
    if (realAncestor !== realRoot && !inside(realRoot, realAncestor)) {
      throw new BakeError(
        `Refusing to write "${writes[i].relPath}": it resolves outside the theme folder through a symlink.`
      )
    }
  }

  if (await fs.pathExists(stagingRoot)) {
    throw new BakeError(
      `${stagingRoot} already exists, probably left by an interrupted bake. Its backup/ folder may hold ` +
        `original copies of theme files. Inspect it, restore anything missing, delete it, and run bake again.`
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
  const stagedPath = (i: number) => path.join(stagingRoot, 'new', rel(targets[i]))
  const backupPath = (i: number) => path.join(stagingRoot, 'backup', rel(targets[i]))
  const replaced: number[] = []
  let keepStaging = false
  let failure: BakeError | null = null
  try {
    try {
      for (let i = 0; i < writes.length; i++) {
        await fs.mkdir(path.dirname(stagedPath(i)), { recursive: true })
        const content = writes[i].content
        if (typeof content === 'string') await fsOps.writeFile(stagedPath(i), content, 'utf8')
        else await fsOps.writeFile(stagedPath(i), content)
        if (existed[i]) await fs.chmod(stagedPath(i), (await fs.stat(targets[i])).mode & 0o7777)
      }
      for (let i = 0; i < writes.length; i++) {
        if (!existed[i]) continue
        await fs.mkdir(path.dirname(backupPath(i)), { recursive: true })
        await fsOps.copyFile(targets[i], backupPath(i))
      }
      for (let i = 0; i < writes.length; i++) {
        await fs.mkdir(path.dirname(targets[i]), { recursive: true })
        await fsOps.rename(stagedPath(i), targets[i])
        replaced.push(i)
      }
    } catch (err) {
      const stuck: string[] = []
      for (const i of [...replaced].reverse()) {
        try {
          if (existed[i]) await fsOps.rename(backupPath(i), targets[i])
          else await fs.remove(targets[i])
        } catch {
          stuck.push(rel(targets[i]))
        }
      }
      for (const dir of [...missingDirs].sort((a, b) => b.length - a.length)) {
        try {
          if ((await fs.pathExists(dir)) && (await fs.readdir(dir)).length === 0) {
            await fs.rmdir(dir)
          }
        } catch {
          // An empty folder left behind is harmless.
        }
      }
      if (stuck.length === 0) {
        failure = new BakeError(`Bake failed and the theme was left unchanged: ${message(err)}`)
      } else {
        keepStaging = true
        failure = new BakeError(
          `Bake failed (${message(err)}) and the rollback was incomplete, so the theme may be partly changed. ` +
            `The originals are kept in ${path.join(stagingRoot, 'backup')}: ${stuck.join(', ')}. ` +
            `Copy them back into the theme, then delete ${stagingRoot}.`
        )
      }
    }
  } finally {
    if (!keepStaging) {
      try {
        await fs.remove(stagingRoot)
      } catch (rmErr) {
        const note = `Could not delete ${stagingRoot} (${message(rmErr)}). Delete it before running bake again.`
        failure = new BakeError(failure ? `${failure.message} ${note}` : note)
      }
    }
  }
  if (failure) throw failure
}
