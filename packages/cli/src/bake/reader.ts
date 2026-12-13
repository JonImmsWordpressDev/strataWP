/**
 * Read a site's Site Editor items with `wp eval`, locally or over SSH.
 * Read-only: the PHP only calls read functions.
 */

import { execa } from 'execa'
import { SSHDeployer } from '../deployers/ssh'
import type { EnvironmentConfig } from '../utils/deploy-config'
import type { BakeEnvironment } from './environment'
import { BakeError } from './errors'
import { END_MARKER, READER_PHP, READER_VERSION, START_MARKER } from './reader-script'

export { READER_VERSION }

const TIMEOUT_MS = 120_000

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

export type Exec = (cmd: string, args: string[], timeoutMs?: number) => Promise<string>
export type RunRemote = (
  config: EnvironmentConfig,
  command: string,
  timeoutMs?: number
) => Promise<string>

const SLUG_PATTERN = /^[A-Za-z0-9._-]+$/

/** A PHP expression for `marker` built from two string parts, so the literal is never in the code. */
function phpMarker(marker: string): string {
  const mid = Math.floor(marker.length / 2)
  return `'${marker.slice(0, mid)}' . '${marker.slice(mid)}'`
}

export function buildReaderCode(themeSlug: string): string {
  if (!SLUG_PATTERN.test(themeSlug)) {
    throw new BakeError(
      `Theme slug "${themeSlug}" has characters outside A-Z, a-z, 0-9, ".", "_" and "-".`
    )
  }
  const values: Record<string, string> = {
    __THEME__: JSON.stringify(themeSlug),
    __START__: phpMarker(START_MARKER),
    __END__: phpMarker(END_MARKER),
    __VERSION__: String(READER_VERSION),
  }
  return READER_PHP.replace(/__(?:THEME|START|END|VERSION)__/g, (token) => values[token])
}

export function parseReaderOutput(stdout: string, environment: string): SiteSnapshot {
  const start = stdout.indexOf(START_MARKER)
  const end = stdout.lastIndexOf(END_MARKER)
  if (start === -1 || end < start + START_MARKER.length) {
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
  const d = data as unknown as Record<string, unknown>
  const arrays = ['templates', 'navigation', 'syncedPatterns', 'otherThemes']
  if (
    typeof d.site !== 'object' ||
    d.site === null ||
    arrays.some((key) => !Array.isArray(d[key]))
  ) {
    throw new BakeError(`Environment "${environment}" returned bake data with an unexpected shape.`)
  }
  return data
}

const defaultExec: Exec = async (cmd, args, timeoutMs = TIMEOUT_MS) => {
  const result = await execa(cmd, args, { shell: false, timeout: timeoutMs })
  return result.stdout
}

const defaultRunRemote: RunRemote = async (config, command, timeoutMs = TIMEOUT_MS) => {
  const deployer = new SSHDeployer(config)
  let timer: NodeJS.Timeout | undefined
  try {
    await deployer.connect()
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(Object.assign(new Error('timed out'), { timedOut: true })),
        timeoutMs
      )
    })
    return await Promise.race([deployer.executeCommand(command), timeout])
  } finally {
    clearTimeout(timer)
    // Also runs when the timer fires, so a hung command does not keep the socket open.
    await deployer.disconnect()
  }
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export async function readSite(
  env: BakeEnvironment,
  themeSlug: string,
  deps: { exec?: Exec; runRemote?: RunRemote; timeoutMs?: number } = {}
): Promise<SiteSnapshot> {
  const code = buildReaderCode(themeSlug)
  let stdout: string
  try {
    if (env.kind === 'local') {
      const exec = deps.exec ?? defaultExec
      const [cmd, ...base] = env.wpCli
      stdout = await exec(
        cmd,
        [...base, 'eval', code, ...(env.wpPath ? ['--path=' + env.wpPath] : [])],
        deps.timeoutMs
      )
    } else {
      const runRemote = deps.runRemote ?? defaultRunRemote
      const command = `wp eval ${shellQuote(code)}${env.wpPath ? ` --path=${shellQuote(env.wpPath)}` : ''}`
      stdout = await runRemote(env.config, command, deps.timeoutMs)
    }
  } catch (error) {
    if (error instanceof BakeError) throw error
    const e = error as { timedOut?: boolean; stderr?: unknown; message?: string; code?: unknown }
    if (e?.timedOut) {
      throw new BakeError(
        `Reading environment "${env.name}" timed out after ${(deps.timeoutMs ?? TIMEOUT_MS) / 1000} s.`
      )
    }
    if (env.kind === 'local' && e?.code === 'ENOENT') {
      throw new BakeError(
        `WP-CLI command "${env.wpCli[0]}" was not found for environment "${env.name}"`
      )
    }
    // Never echo the command line: it carries the whole PHP script.
    const stderr = typeof e?.stderr === 'string' ? e.stderr.trim() : ''
    const reason = stderr || (env.kind === 'ssh' ? e?.message : undefined) || 'the command failed'
    throw new BakeError(`Could not read environment "${env.name}": ${reason.slice(0, 500)}`)
  }
  return parseReaderOutput(stdout, env.name)
}
