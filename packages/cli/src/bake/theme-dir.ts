import fs from 'fs-extra'
import path from 'path'
import { BakeError } from './errors'

/** Bake runs from a theme directory: one with a style.css that has a Theme Name header. */
export async function assertThemeDir(dir: string): Promise<void> {
  const hint =
    'Run bake from a theme directory (one with a style.css that has a Theme Name header).'
  if (await fs.pathExists(path.join(dir, 'pnpm-workspace.yaml'))) {
    throw new BakeError(`${dir} is a monorepo root, not a theme directory. ${hint}`)
  }
  const styleCss = path.join(dir, 'style.css')
  const header = (await fs.pathExists(styleCss)) ? await fs.readFile(styleCss, 'utf8') : ''
  if (!/^[ \t/*#@]*Theme Name:/im.test(header)) {
    throw new BakeError(`${dir} is not a theme directory. ${hint}`)
  }
}
