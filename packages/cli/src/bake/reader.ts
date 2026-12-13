/**
 * Read a site's Site Editor items with `wp eval`, locally or over SSH.
 * Read-only: the PHP only calls read functions.
 */

import { execa } from 'execa'
import { SSHDeployer } from '../deployers/ssh'
import type { EnvironmentConfig } from '../utils/deploy-config'
import type { BakeEnvironment } from './environment'
import { BakeError } from './errors'
import { END_MARKER, READER_PHP, START_MARKER } from './reader-script'

export const READER_VERSION = 1

export interface SiteItem {
  type: 'wp_template' | 'wp_template_part'
  slug: string
  title: string
  content: string
  modifiedGmt: string // ISO 8601 UTC
  area: string | null
  origin: string | null
  plugin: string | null
}

export interface SiteSnapshot {
  readerVersion: 1
  site: { homeUrl: string; wpVersion: string; activeStylesheet: string }
  theme: string
  templates: SiteItem[]
  globalStyles: { content: string; modifiedGmt: string } | null
  navigation: Array<{ id: number; title: string; content: string; modifiedGmt: string }>
  syncedPatterns: Array<{ id: number; title: string }>
  otherThemes: Array<{ type: string; slug: string; theme: string }>
}

export type Exec = (cmd: string, args: string[]) => Promise<string>
export type RunRemote = (config: EnvironmentConfig, command: string) => Promise<string>

const SLUG_PATTERN = /^[A-Za-z0-9._-]+$/

export function buildReaderCode(themeSlug: string): string {
  if (!SLUG_PATTERN.test(themeSlug)) {
    throw new BakeError(
      `Theme slug "${themeSlug}" has characters outside A-Z, a-z, 0-9, ".", "_" and "-".`
    )
  }
  return READER_PHP.replace('__THEME__', () => JSON.stringify(themeSlug))
}

export function parseReaderOutput(stdout: string, environment: string): SiteSnapshot {
  const start = stdout.indexOf(START_MARKER)
  const end = stdout.indexOf(END_MARKER, start + START_MARKER.length)
  if (start === -1 || end === -1) {
    throw new BakeError(
      `Environment "${environment}" returned no bake data. Check that WP-CLI can load WordPress there.`
    )
  }
  let data: SiteSnapshot
  try {
    data = JSON.parse(stdout.slice(start + START_MARKER.length, end))
  } catch {
    throw new BakeError(`Environment "${environment}" returned bake data that is not valid JSON.`)
  }
  if (!data || data.readerVersion !== READER_VERSION) {
    throw new BakeError(
      `Environment "${environment}" returned reader version ${String(
        (data as { readerVersion?: unknown } | null)?.readerVersion
      )}; this CLI reads version ${READER_VERSION}.`
    )
  }
  return data
}

const defaultExec: Exec = async (cmd, args) => {
  const result = await execa(cmd, args, { shell: false })
  return result.stdout
}

const defaultRunRemote: RunRemote = async (config, command) => {
  const deployer = new SSHDeployer(config)
  await deployer.connect()
  try {
    return await deployer.executeCommand(command)
  } finally {
    await deployer.disconnect()
  }
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export async function readSite(
  env: BakeEnvironment,
  themeSlug: string,
  deps: { exec?: Exec; runRemote?: RunRemote } = {}
): Promise<SiteSnapshot> {
  const code = buildReaderCode(themeSlug)
  let stdout: string
  try {
    if (env.kind === 'local') {
      const exec = deps.exec ?? defaultExec
      const [cmd, ...base] = env.wpCli
      stdout = await exec(cmd, [
        ...base,
        'eval',
        code,
        ...(env.wpPath ? ['--path=' + env.wpPath] : []),
      ])
    } else {
      const runRemote = deps.runRemote ?? defaultRunRemote
      const command = `wp eval ${shellQuote(code)}${env.wpPath ? ` --path=${shellQuote(env.wpPath)}` : ''}`
      stdout = await runRemote(env.config, command)
    }
  } catch (error) {
    if (error instanceof BakeError) throw error
    throw new BakeError(
      `Could not read environment "${env.name}": ${error instanceof Error ? error.message : String(error)}`
    )
  }
  return parseReaderOutput(stdout, env.name)
}
