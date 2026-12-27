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

/** The README's part of the front door: from its heading to the next one. */
function readmeSection(): string {
  const readme = read('README.md')
  const from = readme.indexOf('## Build a site with an AI agent')
  const to = readme.indexOf('\n## ', from + 1)
  return from === -1 ? '' : readme.slice(from, to === -1 ? undefined : to)
}

const linkTargets = (text: string): string[] =>
  [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1])

/** Paths named by blob/main URLs into this repository, bare or in a link. */
function blobPaths(text: string): string[] {
  return text
    .split(BLOB_URL)
    .slice(1)
    .map((rest) => /^[^\s)<>"'`#?]*/.exec(rest)![0].replace(/[.,;:]+$/, ''))
}

/** Repository paths a file points at, through links, URLs and backticks. */
function repoPaths(file: string, text = read(file)): string[] {
  const relative = linkTargets(text)
    .map((target) => target.split('#')[0])
    .filter((target) => target !== '' && !/^[a-z]+:/i.test(target))
    .map((target) => posix.join(posix.dirname(file), target))
  return [...relative, ...blobPaths(text), ...[...text.matchAll(REPO_PATH)].map((m) => m[1])]
}

/** A line once per choice of each `<a|b>` placeholder; other placeholders become `sample`. */
function alternatives(line: string): string[] {
  const placeholder = /<([^>]+)>/.exec(line)
  if (!placeholder) return [line]
  const [all, value] = placeholder
  return (value.includes('|') ? value.split('|') : ['sample']).flatMap((choice) =>
    alternatives(line.replace(all, () => choice))
  )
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
    for (const filled of alternatives(command[1].replace(/\s#.*$/, ''))) {
      found.push((filled.match(/"[^"]*"|\S+/g) ?? []).map((t) => t.replace(/^"(.*)"$/, '$1')))
    }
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

  it('every link in llms.txt is a blob/main URL of this repository', () => {
    const targets = linkTargets(read('llms.txt'))
    expect(targets.length).toBeGreaterThan(0)
    expect(targets.filter((target) => !target.startsWith(BLOB_URL))).toEqual([])
  })

  it('every repository link in llms.txt, the guide and the README section exists', () => {
    const paths = [
      ...['llms.txt', GUIDE].flatMap((file) => {
        const found = repoPaths(file)
        expect(found.length, `${file} names no repository path`).toBeGreaterThan(0)
        return found
      }),
      ...repoPaths('README.md', readmeSection()),
    ]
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
