import { afterEach, describe, expect, it, vi } from 'vitest'
import { doctorCommand, formatDoctor } from '../commands/doctor'
import type { DoctorEnv } from '../doctor/checks'

afterEach(() => {
  process.exitCode = undefined
  vi.restoreAllMocks()
})

describe('formatDoctor', () => {
  it('prints one line per check and a summary', () => {
    const text = formatDoctor([
      { id: 'a', title: 'A', status: 'pass', message: 'ok' },
      { id: 'b', title: 'B', status: 'warn', message: 'hmm' },
    ])
    expect(text).toContain('A: ok')
    expect(text).toContain('B: hmm')
    expect(text).toContain('1 passed, 1 warnings, 0 failed')
  })
})

describe('doctorCommand', () => {
  it('prints JSON and exits 1 when a check fails', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const env: DoctorEnv = {
      themeDir: '/nonexistent/theme',
      homeDir: '/nonexistent/home',
      nodeVersion: '20.11.0',
      platform: 'linux',
      run: async () => ({ ok: false, stdout: '' }),
    }
    await doctorCommand({ json: true }, env)
    const output = JSON.parse(log.mock.calls[0][0] as string)
    expect(output.checks).toHaveLength(11)
    expect(output.checks.find((c: { id: string }) => c.id === 'core').status).toBe('fail')
    expect(process.exitCode).toBe(1)
  })
})
