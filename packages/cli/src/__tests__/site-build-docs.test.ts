import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseCreateArgs } from '../create-options'

// The front door for an agent asked to build a site: the contributor files send
// it to one guide, and the guide's paths and scaffold command have to be real.

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const GUIDE = 'docs/guide/build-a-site-with-ai.md'
const FALLBACK_PLAYBOOK = 'packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md'
const BLOB_URL = 'https://github.com/JonImmsWordpressDev/strataWP/blob/main/'
// A backticked path is a repository path only under these folders; others (such
// as `.ai/...`) are paths inside the scaffolded theme.
const REPO_PATH = /`((?:docs|packages|examples|plugins|scripts)\/[^`\s<>*]+)`/g

const read = (file: string): string => readFileSync(join(REPO_ROOT, file), 'utf-8')

/** Repository paths a file points at, through Markdown links and backticks. */
function repoPaths(file: string): string[] {
  const text = read(file)
  const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1].split('#')[0])
    .flatMap((target) => {
      if (target.startsWith(BLOB_URL)) return [target.slice(BLOB_URL.length)]
      if (target === '' || /^[a-z]+:/i.test(target)) return []
      return [posix.join(posix.dirname(file), target)]
    })
  return [...links, ...[...text.matchAll(REPO_PATH)].map((m) => m[1])]
}

/** The argv of every create-stratawp command in a file's code blocks. */
function createCommands(file: string): string[][] {
  const found: string[][] = []
  let inCode = false
  for (const line of read(file).split('\n')) {
    if (/^\s*```/.test(line)) {
      inCode = !inCode
      continue
    }
    const command = inCode && /create-stratawp(?:@latest)?\s+(.*)$/.exec(line)
    if (!command) continue
    const filled = command[1]
      .replace(/\s#.*$/, '')
      .replace(/<([^>]+)>/g, (_all, value: string) =>
        value.includes('|') ? value.split('|')[0] : 'sample'
      )
    found.push((filled.match(/"[^"]*"|\S+/g) ?? []).map((t) => t.replace(/^"(.*)"$/, '$1')))
  }
  return found
}

describe('front door for agents building a site', () => {
  it('AGENTS.md and CLAUDE.md send site builders to the guide before anything else', () => {
    for (const file of ['AGENTS.md', 'CLAUDE.md']) {
      const head = read(file).split('\n').slice(0, 20).join('\n')
      expect(head).toContain(GUIDE)
      expect(head).toMatch(/do not (work|build) in(side)? this repository/i)
    }
  })

  it('README has the agent section above Requirements', () => {
    const readme = read('README.md')
    const at = readme.indexOf('## Build a site with an AI agent')
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(readme.indexOf('## Requirements'))
  })

  it('every relative link in llms.txt and the guide points at a file that exists', () => {
    const paths = ['llms.txt', GUIDE].flatMap((file) => {
      const found = repoPaths(file)
      expect(found.length, `${file} names no repository path`).toBeGreaterThan(0)
      return found
    })
    const missing = [...new Set(paths)].filter((path) => !existsSync(join(REPO_ROOT, path)))
    expect(missing).toEqual([])
  })

  it('every create-stratawp line in the guide and README parses', () => {
    for (const file of [GUIDE, 'README.md']) {
      const commands = createCommands(file)
      expect(commands.length, `${file} shows no create-stratawp command`).toBeGreaterThan(0)
      for (const argv of commands) {
        expect(() => parseCreateArgs(argv), `${file}: ${argv.join(' ')}`).not.toThrow()
        // An agent cannot answer prompts, so the guide's command must not ask any.
        if (file === GUIDE) expect(parseCreateArgs(argv)).toMatchObject({ yes: true })
      }
    }
  })

  it('guide names the fallback playbook path', () => {
    expect(read(GUIDE)).toContain(FALLBACK_PLAYBOOK)
  })
})
