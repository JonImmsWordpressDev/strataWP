import fs from 'fs-extra'
import path from 'path'
import { CORE_PACKAGE, requiresCore } from './core-package.js'

/**
 * `composer update stratawp/core` refuses to run without composer.lock, and a
 * scaffold ships none. Scaffolding runs `composer install` to create it.
 */

export type ComposerLockResult = 'installed' | 'exists' | 'not-needed' | 'no-composer' | 'failed'

/** Runs a command in the theme folder; true when it exits 0. */
export type RunCommand = (command: string, args: string[], cwd: string) => Promise<boolean>

export const COMPOSER_INSTALL_ARGS = ['install', '--no-interaction', '--no-progress']

/** The next-steps line for a theme whose lock still has to be created. */
export const COMPOSER_LOCK_HINT = `composer install   # creates composer.lock, which \`composer update ${CORE_PACKAGE}\` needs`

/** True when composer.json requires core and there is no composer.lock yet. */
export async function needsComposerLock(themeDir: string): Promise<boolean> {
  const composerJson = await fs.readJson(path.join(themeDir, 'composer.json')).catch(() => null)
  return requiresCore(composerJson) && !(await fs.pathExists(path.join(themeDir, 'composer.lock')))
}

export async function ensureComposerLock(
  themeDir: string,
  run: RunCommand
): Promise<ComposerLockResult> {
  const composerJson = await fs.readJson(path.join(themeDir, 'composer.json')).catch(() => null)
  if (!requiresCore(composerJson)) return 'not-needed'
  if (!(await needsComposerLock(themeDir))) return 'exists'
  if (!(await run('composer', ['--version'], themeDir))) return 'no-composer'
  if (!(await run('composer', COMPOSER_INSTALL_ARGS, themeDir))) return 'failed'
  return (await fs.pathExists(path.join(themeDir, 'composer.lock'))) ? 'installed' : 'failed'
}
