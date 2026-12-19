import { afterEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import {
  BETA_REPORT_URL,
  BETA_STATE_FILE,
  betaFeatureFor,
  betaNoticeLine,
  showBetaNotice,
} from '../beta'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

function tempDir(theme: boolean): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-beta-'))
  dirs.push(dir)
  if (theme) fs.writeFileSync(path.join(dir, 'style.css'), '/*\nTheme Name: Demo\n*/\n')
  return dir
}

describe('betaFeatureFor', () => {
  it('maps bake, deploy, rollback and sync commands to their feature', () => {
    expect(['bake', 'bake:plan', 'bake:clear'].map(betaFeatureFor)).toEqual([
      'bake',
      'bake',
      'bake',
    ])
    expect(
      ['deploy', 'deploy:setup', 'deploy:list', 'deploy:test', 'rollback', 'rollback:list'].map(
        betaFeatureFor
      )
    ).toEqual(['deploy', 'deploy', 'deploy', 'deploy', 'deploy', 'deploy'])
    expect(
      ['sync:db:pull', 'sync:db:push', 'sync:templates', 'sync:templates:list'].map(betaFeatureFor)
    ).toEqual(['sync', 'sync', 'sync', 'sync'])
  })

  it('leaves stable commands alone', () => {
    for (const name of [
      'dev',
      'build',
      'bundle',
      'block:new',
      'theme:review',
      'tokens',
      'doctor',
    ]) {
      expect(betaFeatureFor(name)).toBeNull()
    }
  })
})

describe('showBetaNotice', () => {
  it('prints once per theme and feature, and remembers it in .stratawp/', () => {
    const dir = tempDir(true)
    const lines: string[] = []
    const write = (line: string) => lines.push(line)

    expect(showBetaNotice('bake', dir, write)).toBe(true)
    expect(showBetaNotice('bake', dir, write)).toBe(false)
    expect(showBetaNotice('deploy', dir, write)).toBe(true)

    expect(lines).toEqual([betaNoticeLine('bake'), betaNoticeLine('deploy')])
    expect(lines[0]).toBe(`stratawp bake is beta: report problems at ${BETA_REPORT_URL}`)
    expect(fs.readJsonSync(path.join(dir, BETA_STATE_FILE))).toEqual({ shown: ['bake', 'deploy'] })
  })

  it('prints every time outside a theme folder and writes nothing', () => {
    const dir = tempDir(false)
    const lines: string[] = []
    showBetaNotice('sync', dir, (line) => lines.push(line))
    showBetaNotice('sync', dir, (line) => lines.push(line))
    expect(lines).toHaveLength(2)
    expect(fs.existsSync(path.join(dir, '.stratawp'))).toBe(false)
  })

  it('prints again and repairs a state file it cannot read', () => {
    const dir = tempDir(true)
    fs.outputFileSync(path.join(dir, BETA_STATE_FILE), '{not json')
    const lines: string[] = []
    expect(showBetaNotice('bake', dir, (line) => lines.push(line))).toBe(true)
    expect(fs.readJsonSync(path.join(dir, BETA_STATE_FILE))).toEqual({ shown: ['bake'] })
  })
})
