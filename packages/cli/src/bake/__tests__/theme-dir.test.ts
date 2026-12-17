import { describe, expect, it } from 'vitest'
import { isWorkspaceRoot, workspacePackages } from '../theme-dir'
import { buildPnpmWorkspaceYaml } from '../../minimal-files'

describe('workspacePackages', () => {
  it('reads a block list, without quotes or comments', () => {
    expect(
      workspacePackages(
        'packages:\n  - \'packages/*\'\n  # note\n  - "examples/*" # x\nallowBuilds:\n  esbuild: true\n'
      )
    ).toEqual(['packages/*', 'examples/*'])
  })

  it('reads a flow list', () => {
    expect(workspacePackages("packages: ['.', 'tools/*']\n")).toEqual(['.', 'tools/*'])
  })

  it('returns nothing without a packages key', () => {
    expect(workspacePackages('allowBuilds:\n  esbuild: true\n')).toEqual([])
  })
})

describe('isWorkspaceRoot', () => {
  it('is false for the pnpm-workspace.yaml scaffolded themes ship', () => {
    expect(isWorkspaceRoot(buildPnpmWorkspaceYaml())).toBe(false)
  })

  it("is false for packages: ['./'] and an empty list", () => {
    expect(isWorkspaceRoot("packages:\n  - './'\n")).toBe(false)
    expect(isWorkspaceRoot('packages: []\n')).toBe(false)
  })

  it('is true when the list names other folders', () => {
    expect(isWorkspaceRoot("packages:\n  - 'packages/*'\n  - 'examples/*'\n")).toBe(true)
    expect(isWorkspaceRoot("packages: ['.', 'plugins/*']\n")).toBe(true)
  })

  it("is true for this repository's own pnpm-workspace.yaml", async () => {
    const { readFile } = await import('fs/promises')
    const { fileURLToPath } = await import('url')
    const root = fileURLToPath(new URL('../../../../../pnpm-workspace.yaml', import.meta.url))
    expect(isWorkspaceRoot(await readFile(root, 'utf8'))).toBe(true)
  })
})
