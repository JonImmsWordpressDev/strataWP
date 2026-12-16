import { beforeEach, describe, expect, it, vi } from 'vitest'

// Pins the option objects commander hands to each action. Commander camelCases
// kebab-case flags (--dry-run -> dryRun) and turns --no-x into x: false, so the
// handlers must read those keys; the handler tests check that they do.

const handlers = vi.hoisted(() => ({
  deploy: vi.fn(),
  syncTemplates: vi.fn(),
  listTemplates: vi.fn(),
  syncDbPull: vi.fn(),
  syncDbPush: vi.fn(),
  bakePlan: vi.fn(),
  bake: vi.fn(),
  bakeClear: vi.fn(),
  explorer: vi.fn(),
  rollback: vi.fn(),
  doctor: vi.fn(),
  tokens: vi.fn(),
}))

vi.mock('@stratawp/explorer', () => ({ startCommand: handlers.explorer }))
vi.mock('../commands/doctor', () => ({ doctorCommand: handlers.doctor }))
vi.mock('../commands/tokens', () => ({ tokensCommand: handlers.tokens }))
vi.mock('../commands/deploy/index', () => ({
  deployCommand: handlers.deploy,
  listCommand: vi.fn(),
  testCommand: vi.fn(),
}))
vi.mock('../commands/deploy/sync-templates', () => ({
  syncTemplatesCommand: handlers.syncTemplates,
  listTemplatesCommand: handlers.listTemplates,
}))
vi.mock('../commands/sync', () => ({
  syncDbPullCommand: handlers.syncDbPull,
  syncDbPushCommand: handlers.syncDbPush,
}))

vi.mock('../commands/bake', () => ({
  bakePlanCommand: handlers.bakePlan,
  bakeCommand: handlers.bake,
  bakeClearCommand: handlers.bakeClear,
}))

vi.mock('../commands/rollback', () => ({
  rollbackCommand: handlers.rollback,
  rollbackListCommand: vi.fn(),
  rollbackDiffCommand: vi.fn(),
  rollbackMarkStableCommand: vi.fn(),
}))

import { createProgram } from '../program'

async function run(...args: string[]) {
  await createProgram().parseAsync(args, { from: 'user' })
}

function optionsOf(handler: ReturnType<typeof vi.fn>) {
  expect(handler).toHaveBeenCalledTimes(1)
  return handler.mock.calls[0][1]
}

beforeEach(() => {
  for (const handler of Object.values(handlers)) handler.mockReset()
})

describe('parsed option shape', () => {
  it('deploy: --dry-run, --no-backup and --no-build', async () => {
    await run('deploy', 'production', '--dry-run', '--no-backup', '--no-build', '--force')
    expect(optionsOf(handlers.deploy)).toMatchObject({
      dryRun: true,
      backup: false,
      build: false,
      force: true,
    })
  })

  it('deploy: backup and build default to true', async () => {
    await run('deploy', 'production')
    expect(optionsOf(handlers.deploy)).toMatchObject({ backup: true, build: true })
  })

  it('deploy: --clear-baked, and no Command object where the deps go', async () => {
    await run('deploy', 'production', '--clear-baked')
    expect(optionsOf(handlers.deploy)).toMatchObject({ clearBaked: true })
    expect(handlers.deploy.mock.calls[0]).toHaveLength(2)
  })

  it('sync:templates: --dry-run, --wp-path and --wp-cli', async () => {
    await run(
      'sync:templates',
      'production',
      '--dry-run',
      '--wp-path',
      '/wp',
      '--wp-cli',
      '/bin/wp'
    )
    expect(optionsOf(handlers.syncTemplates)).toMatchObject({
      dryRun: true,
      wpPath: '/wp',
      wpCli: '/bin/wp',
    })
  })

  it('sync:templates:list: --wp-path and --wp-cli', async () => {
    await run('sync:templates:list', 'production', '--wp-path', '/wp', '--wp-cli', '/bin/wp')
    expect(optionsOf(handlers.listTemplates)).toMatchObject({ wpPath: '/wp', wpCli: '/bin/wp' })
  })

  it('sync:db:pull: --no-url-replace and --dry-run', async () => {
    await run('sync:db:pull', 'production', '--no-url-replace', '--dry-run')
    expect(optionsOf(handlers.syncDbPull)).toMatchObject({ urlReplace: false, dryRun: true })
  })

  it('sync:db:push: --no-url-replace, --dry-run and --force', async () => {
    await run('sync:db:push', 'staging', '--no-url-replace', '--dry-run', '--force')
    expect(optionsOf(handlers.syncDbPush)).toMatchObject({
      urlReplace: false,
      dryRun: true,
      force: true,
    })
  })

  it('rollback: environment, optional snapshot and --force', async () => {
    await run('rollback', 'production', '2', '--force')
    expect(handlers.rollback).toHaveBeenCalledWith('production', '2', { force: true })

    handlers.rollback.mockReset()
    await run('rollback', 'production')
    expect(handlers.rollback).toHaveBeenCalledWith('production', undefined, {})
  })

  it('bake:plan: --only, --json and --theme', async () => {
    await run('bake:plan', 'local', '--only', 'parts,styles', '--json', '--theme', 'my-theme')
    expect(handlers.bakePlan.mock.calls[0][0]).toBe('local')
    expect(optionsOf(handlers.bakePlan)).toMatchObject({
      only: 'parts,styles',
      json: true,
      theme: 'my-theme',
    })
  })

  it('bake: the description names Global Styles and fonts, not only templates and parts', () => {
    const bake = createProgram().commands.find((c) => c.name() === 'bake')
    expect(bake?.description()).toMatch(/templates, parts, synced patterns and Global Styles/)
    expect(bake?.description()).toMatch(/fonts/)
  })

  it('bake: its six options reach the action', async () => {
    await run(
      'bake',
      'local',
      '--only',
      'parts',
      '--dry-run',
      '--yes-to-safe',
      '--accept-suggested',
      '--force',
      '--theme',
      'my-theme'
    )
    expect(handlers.bake.mock.calls[0][0]).toBe('local')
    expect(optionsOf(handlers.bake)).toMatchObject({
      only: 'parts',
      dryRun: true,
      yesToSafe: true,
      acceptSuggested: true,
      force: true,
      theme: 'my-theme',
    })
  })

  it('bake:clear: its four options reach the action', async () => {
    await run('bake:clear', 'production', '--yes', '--dry-run', '--verbose', '--theme', 'my-theme')
    expect(handlers.bakeClear.mock.calls[0][0]).toBe('production')
    expect(optionsOf(handlers.bakeClear)).toEqual({
      yes: true,
      dryRun: true,
      verbose: true,
      theme: 'my-theme',
    })
    expect(handlers.bakeClear.mock.calls[0]).toHaveLength(2)
  })

  it('explorer: -H sets the host, -h shows help', async () => {
    await run('explorer', '-H', '0.0.0.0', '-p', '4000', '--no-open')
    expect(handlers.explorer).toHaveBeenCalledWith({ port: 4000, host: '0.0.0.0', open: false })

    const program = createProgram().exitOverride()
    let help = ''
    for (const command of program.commands) {
      command.exitOverride().configureOutput({ writeOut: (text) => (help += text) })
    }
    await expect(program.parseAsync(['explorer', '-h'], { from: 'user' })).rejects.toMatchObject({
      code: 'commander.helpDisplayed',
    })
    expect(help).toContain('-H, --host <host>')
    expect(handlers.explorer).toHaveBeenCalledTimes(1)
  })

  it('doctor: passes only the options, so the real environment is used', async () => {
    await run('doctor', '--json')
    expect(handlers.doctor).toHaveBeenCalledWith({ json: true })
  })

  it('tokens: --theme-json, --check and --strict; css is left to the handler by default', async () => {
    await run('tokens', '--theme-json', 'a/theme.json', '--check', '--strict')
    expect(handlers.tokens).toHaveBeenCalledWith({
      themeJson: 'a/theme.json',
      check: true,
      strict: true,
    })
    expect(handlers.tokens.mock.calls[0]).toHaveLength(1)
  })

  it('tokens: --css <file> and --no-css', async () => {
    await run('tokens', '--css', 'out.css', '--tokens', 'design')
    expect(handlers.tokens.mock.calls[0][0]).toEqual({ css: 'out.css', tokens: 'design' })
    handlers.tokens.mockReset()
    await run('tokens', '--no-css')
    expect(handlers.tokens.mock.calls[0][0]).toEqual({ css: false })
  })

  it('has no placeholder test command', () => {
    expect(createProgram().commands.map((c) => c.name())).not.toContain('test')
  })

  it('has no storybook alias, since Explorer is not Storybook', () => {
    expect(createProgram().commands.map((c) => c.name())).not.toContain('storybook')
  })
})
