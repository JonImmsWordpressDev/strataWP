import fs from 'fs-extra'
import path from 'path'
import { BakeError } from './errors'

/**
 * The entries of a pnpm-workspace.yaml `packages:` list (block or flow style),
 * without quotes. Comments and other keys are ignored.
 */
export function workspacePackages(yaml: string): string[] {
  const lines = yaml.split(/\r?\n/)
  const start = lines.findIndex((line) => /^packages\s*:/.test(line))
  if (start === -1) return []
  const unquote = (value: string) => value.trim().replace(/^['"]|['"]$/g, '')
  const inline = lines[start]
    .replace(/^packages\s*:/, '')
    .replace(/#.*$/, '')
    .trim()
  if (inline.startsWith('[')) {
    return inline
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map(unquote)
      .filter(Boolean)
  }
  const entries: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(line)) continue
    const item = line.match(/^\s+-\s*(.+?)\s*(#.*)?$/)
    if (!item) break
    entries.push(unquote(item[1]))
  }
  return entries.filter(Boolean)
}

/**
 * Whether a pnpm-workspace.yaml makes its folder a monorepo root. Scaffolded
 * themes ship one for pnpm's settings (`allowBuilds`) with `packages: ['.']`,
 * which is the theme itself, so only a list naming other folders counts.
 */
export function isWorkspaceRoot(yaml: string): boolean {
  return workspacePackages(yaml).some((entry) => !/^\.\/?$/.test(entry))
}

/** Bake runs from a theme directory: one with a style.css that has a Theme Name header. */
export async function assertThemeDir(dir: string): Promise<void> {
  const hint =
    'Run bake from a theme directory (one with a style.css that has a Theme Name header).'
  const workspace = path.join(dir, 'pnpm-workspace.yaml')
  if ((await fs.pathExists(workspace)) && isWorkspaceRoot(await fs.readFile(workspace, 'utf8'))) {
    throw new BakeError(`${dir} is a monorepo root, not a theme directory. ${hint}`)
  }
  const styleCss = path.join(dir, 'style.css')
  const header = (await fs.pathExists(styleCss)) ? await fs.readFile(styleCss, 'utf8') : ''
  if (!/^[ \t/*#@]*Theme Name:/im.test(header)) {
    throw new BakeError(`${dir} is not a theme directory. ${hint}`)
  }
}
