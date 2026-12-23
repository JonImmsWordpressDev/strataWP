/**
 * Run PHP through `wp eval`, locally (argv, no shell) or over SSH, with one timeout and one error
 * translation. Shared by the snapshot reader, the font-bytes reader and the clear. Only the clear
 * script writes, and it passes the 'clear' action so its errors say so.
 */

import { SSHDeployer } from '../deployers/ssh'
import { execWithTimeout } from '../utils/exec-timeout'
import type { EnvironmentConfig } from '../utils/deploy-config'
import type { BakeEnvironment } from './environment'
import { BakeError } from './errors'

export const TIMEOUT_MS = 120_000

export type Exec = (cmd: string, args: string[], timeoutMs?: number) => Promise<string>
export type RunRemote = (
  config: EnvironmentConfig,
  command: string,
  timeoutMs?: number
) => Promise<string>
export interface WpEvalDeps {
  exec?: Exec
  runRemote?: RunRemote
  timeoutMs?: number
}

/** A PHP expression for `marker` built from two string parts, so the literal is never in the code. */
export function phpMarker(marker: string): string {
  const mid = Math.floor(marker.length / 2)
  return `'${marker.slice(0, mid)}' . '${marker.slice(mid)}'`
}

const defaultExec: Exec = async (cmd, args, timeoutMs = TIMEOUT_MS) => {
  const result = await execWithTimeout(cmd, args, timeoutMs)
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

/**
 * Run `code` with `wp eval` in `env` and return stdout. Failures become a BakeError worded for
 * `action`: reading (the default) or clearing.
 */
export async function runWpEval(
  env: BakeEnvironment,
  code: string,
  deps: WpEvalDeps = {},
  action: 'read' | 'clear' = 'read'
): Promise<string> {
  try {
    if (env.kind === 'local') {
      const exec = deps.exec ?? defaultExec
      const [cmd, ...base] = env.wpCli
      return await exec(
        cmd,
        [...base, 'eval', code, ...(env.wpPath ? ['--path=' + env.wpPath] : [])],
        deps.timeoutMs
      )
    }
    const runRemote = deps.runRemote ?? defaultRunRemote
    const command = `wp eval ${shellQuote(code)}${env.wpPath ? ` --path=${shellQuote(env.wpPath)}` : ''}`
    return await runRemote(env.config, command, deps.timeoutMs)
  } catch (error) {
    if (error instanceof BakeError) throw error
    const e = error as { timedOut?: boolean; stderr?: unknown; message?: string; code?: unknown }
    if (e?.timedOut) {
      throw new BakeError(
        `${action === 'clear' ? 'Clearing' : 'Reading'} environment "${env.name}" timed out after ${(deps.timeoutMs ?? TIMEOUT_MS) / 1000} s.`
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
    throw new BakeError(
      `Could not ${action === 'clear' ? 'clear' : 'read'} environment "${env.name}": ${reason.slice(0, 500)}`
    )
  }
}
