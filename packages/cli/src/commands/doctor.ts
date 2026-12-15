import os from 'node:os'
import chalk from 'chalk'
import { execa } from 'execa'
import { runDoctor } from '../doctor/checks'
import type { CommandResult, DoctorEnv, DoctorResult } from '../doctor/checks'

interface DoctorOptions {
  json?: boolean
}

async function run(command: string, args: string[]): Promise<CommandResult> {
  try {
    const { exitCode, stdout } = await execa(command, args, { reject: false, timeout: 15000 })
    return { ok: exitCode === 0, stdout }
  } catch {
    return { ok: false, stdout: '' }
  }
}

const SYMBOLS = {
  pass: chalk.green('✔'),
  warn: chalk.yellow('!'),
  fail: chalk.red('✖'),
}

export function formatDoctor(results: DoctorResult[]): string {
  const lines = results.map((r) => `${SYMBOLS[r.status]} ${r.title}: ${r.message}`)
  const count = (status: DoctorResult['status']) =>
    results.filter((r) => r.status === status).length
  lines.push('', `${count('pass')} passed, ${count('warn')} warnings, ${count('fail')} failed`)
  return lines.join('\n')
}

export async function doctorCommand(
  options: DoctorOptions,
  env: DoctorEnv = {
    themeDir: process.cwd(),
    homeDir: os.homedir(),
    nodeVersion: process.versions.node,
    platform: process.platform,
    run,
  }
): Promise<void> {
  const results = await runDoctor(env)
  console.log(options.json ? JSON.stringify({ checks: results }, null, 2) : formatDoctor(results))
  process.exitCode = results.some((r) => r.status === 'fail') ? 1 : 0
}
