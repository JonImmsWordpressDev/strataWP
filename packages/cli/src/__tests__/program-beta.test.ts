import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'

const bakePlan = vi.hoisted(() => vi.fn())
const doctor = vi.hoisted(() => vi.fn())
vi.mock('@stratawp/explorer', () => ({ startCommand: vi.fn() }))
vi.mock('../commands/doctor', () => ({ doctorCommand: doctor }))
vi.mock('../commands/bake', () => ({
  bakePlanCommand: bakePlan,
  bakeCommand: vi.fn(),
  bakeClearCommand: vi.fn(),
}))

import { createProgram } from '../program'
import { betaNoticeLine } from '../utils/beta'

describe('beta commands', () => {
  it('marks bake, deploy, rollback and sync commands [beta] in --help, and nothing else', () => {
    const program = createProgram()
    for (const command of program.commands) {
      const beta = /^(bake|deploy|rollback|sync)(:|$)/.test(command.name())
      expect(command.description().startsWith('[beta] '), command.name()).toBe(beta)
    }
    let help = ''
    program.configureOutput({ writeOut: (s) => (help += s) })
    program.outputHelp()
    expect(help).toContain('Commands marked [beta] are new and may change.')
  })

  describe('notice', () => {
    let cwd: string
    let dir: string
    let stderr: MockInstance<typeof process.stderr.write>

    beforeEach(() => {
      cwd = process.cwd()
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-beta-program-'))
      fs.writeFileSync(path.join(dir, 'style.css'), '/*\nTheme Name: Demo\n*/\n')
      process.chdir(dir)
      stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      bakePlan.mockReset()
    })

    afterEach(() => {
      stderr.mockRestore()
      process.chdir(cwd)
      fs.removeSync(dir)
    })

    it('prints on stderr the first time a beta command runs in a theme, then stays quiet', async () => {
      await createProgram().parseAsync(['bake:plan', 'local', '--json'], { from: 'user' })
      await createProgram().parseAsync(['bake:plan', 'local', '--json'], { from: 'user' })
      expect(bakePlan).toHaveBeenCalledTimes(2)
      const lines = stderr.mock.calls.map((c) => String(c[0]))
      expect(lines).toEqual([`${betaNoticeLine('bake')}\n`])
    })

    it('prints nothing for a stable command', async () => {
      await createProgram().parseAsync(['doctor'], { from: 'user' })
      expect(doctor).toHaveBeenCalledTimes(1)
      expect(stderr).not.toHaveBeenCalled()
      expect(fs.existsSync(path.join(dir, '.stratawp'))).toBe(false)
    })
  })
})
