import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Command } from 'commander'
import { describe, expect, it, vi } from 'vitest'

// Every `stratawp ...` line in the user guides goes through commander's parser
// with the actions stubbed out, so a documented option or command that the CLI
// does not have fails here instead of in a reader's terminal.

vi.mock('@stratawp/explorer', () => ({ startCommand: vi.fn() }))

import { createProgram } from '../program'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
// The step-by-step guide lives in the GitHub wiki; these are the in-repo guides that
// show commands, plus the playbook scaffolded themes ship (identical in every
// template). The minimum keeps a broken parser from passing on zero lines.
const MIN_COMMANDS: Record<string, number> = {
  'README.md': 1,
  'CHEAT_SHEET.md': 10,
  'packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md': 6,
}
const DOCS = Object.keys(MIN_COMMANDS)

const COMMAND_LINE = /^\s*(?:npx |pnpm (?:exec )?)?stratawp\s+(.*)$/
// An indented option line under a synopsis, e.g. `  -p, --port <port>   # Port`.
const OPTION_LINE = /^\s+(?:-[A-Za-z], )?(--[A-Za-z][\w-]*)(?:\s+<[^>]+>)?/

interface DocCommand {
  where: string
  argv: string[]
}

function withoutComment(line: string): string {
  const hash = line.search(/\s#/)
  return (hash === -1 ? line : line.slice(0, hash)).trim()
}

/** `block:new <name> [options]` -> ['block:new', 'name']; optional `[dir]` is dropped. */
function toArgv(text: string): string[] {
  return text
    .split(/\s+/)
    .filter((token) => token && !/^\[.*\]$/.test(token))
    .map((token) => token.replace(/^<(.+)>$/, '$1'))
}

function documentedCommands(file: string, markdown: string): DocCommand[] {
  const found: DocCommand[] = []
  const lines = markdown.split('\n')
  let inCode = false
  let current: DocCommand | undefined

  lines.forEach((line, index) => {
    if (/^\s*```/.test(line)) {
      inCode = !inCode
      current = undefined
      return
    }
    if (!inCode) return

    const command = COMMAND_LINE.exec(line)
    if (command) {
      current = { where: `${file}:${index + 1}`, argv: toArgv(withoutComment(command[1])) }
      found.push(current)
      return
    }

    const option = current && OPTION_LINE.exec(line)
    if (current && option) {
      current.argv.push(option[1])
      if (/^\s+(?:-[A-Za-z], )?--[\w-]+\s+<[^>]+>/.test(line)) current.argv.push('value')
      return
    }
    current = undefined
  })
  return found
}

function stub(command: Command): void {
  command.exitOverride()
  command.configureOutput({ writeOut: () => {}, writeErr: () => {} })
  command.action(() => {})
  for (const sub of command.commands) stub(sub)
}

async function parses(argv: string[]): Promise<string | undefined> {
  const program = createProgram()
  stub(program)
  try {
    await program.parseAsync(argv, { from: 'user' })
    return undefined
  } catch (error) {
    const code = (error as { code?: string }).code
    // --help and --version end the parse on purpose.
    if (code === 'commander.helpDisplayed' || code === 'commander.version') return undefined
    return error instanceof Error ? error.message : String(error)
  }
}

const commands = DOCS.flatMap((file) =>
  documentedCommands(file, readFileSync(join(REPO_ROOT, file), 'utf-8'))
)

describe('documented stratawp commands', () => {
  it('finds the command lines in every guide', () => {
    for (const file of DOCS) {
      expect(commands.filter((c) => c.where.startsWith(file)).length).toBeGreaterThanOrEqual(
        MIN_COMMANDS[file]
      )
    }
  })

  it.each(commands.map((c) => [c.where, c.argv.join(' '), c.argv] as const))(
    '%s: stratawp %s',
    async (_where, _line, argv) => {
      expect(await parses(argv)).toBeUndefined()
    }
  )

  it('rejects an option the CLI does not have', async () => {
    expect(await parses(['block:new', 'hero', '--type=dynamic'])).toMatch(/unknown option/)
  })

  it('collects indented option lines under a synopsis', () => {
    const markdown = [
      '```bash',
      'stratawp explorer [options]',
      '  -p, --port <port>          # Port',
      '  --no-open                  # Do not open',
      '',
      'stratawp deploy production --dry-run   # Preview',
      '```',
    ].join('\n')
    expect(documentedCommands('X.md', markdown).map((c) => c.argv)).toEqual([
      ['explorer', '--port', 'value', '--no-open'],
      ['deploy', 'production', '--dry-run'],
    ])
  })
})
