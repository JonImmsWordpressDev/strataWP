import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer } from './server'
import type { ToolDeps } from './tools'

// Absolute path to the built bin, resolved relative to this test file.
const __filename = fileURLToPath(import.meta.url)
const DIST_BIN = resolve(__filename, '../../dist/index.js')

// Absolute path to the basic-theme example used as a discovery fixture.
const BASIC_THEME_DIR = resolve(fileURLToPath(import.meta.url), '../../../../examples/basic-theme')

/**
 * Connects an in-process client to a fresh server over a linked pair of
 * InMemoryTransports. Returns the client plus the protocol version the server
 * negotiated during initialize().
 *
 * There is no public accessor on Client/Transport for the negotiated protocol
 * version, but the SDK calls `transport.setProtocolVersion(version)` on the
 * client transport when the initialize response arrives
 * (client/index.js -> `if (transport.setProtocolVersion) ...`). We wrap that
 * callback to capture the real negotiated value rather than asserting a guess.
 */
async function connect(
  rootDir?: string,
  deps?: ToolDeps
): Promise<{ client: Client; negotiatedVersion: string | undefined }> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()

  // `setProtocolVersion` is an optional member on the Transport interface that
  // InMemoryTransport doesn't statically declare; widen to Transport to set it.
  const captureTransport = clientTransport as Transport
  let negotiatedVersion: string | undefined
  const originalSet = captureTransport.setProtocolVersion?.bind(captureTransport)
  captureTransport.setProtocolVersion = (version: string) => {
    negotiatedVersion = version
    originalSet?.(version)
  }

  const server = createServer(rootDir, deps)
  const client = new Client({ name: 'test-client', version: '0.0.0' })

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

  return { client, negotiatedVersion }
}

let client: Client
const ENV_KEYS = [
  'STRATAWP_MCP_ROOT',
  'STRATAWP_MCP_ALLOWED_WP_CLI',
  'STRATAWP_MCP_ALLOWED_WP_PATHS',
] as const
let savedEnv: Record<string, string | undefined> = {}

beforeEach(async () => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))
  delete process.env['STRATAWP_MCP_ALLOWED_WP_CLI']
  delete process.env['STRATAWP_MCP_ALLOWED_WP_PATHS']
  // Scaffold tests write into temp dirs, so the workspace root is the temp dir.
  process.env['STRATAWP_MCP_ROOT'] = tmpdir()
  // Default server: tools only tests use process.cwd() for discovery (empty dir is fine).
  const connected = await connect()
  client = connected.client
})

afterEach(async () => {
  await client.close()
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
})

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'stratawp-mcp-'))
}

describe('@stratawp/mcp server tools', () => {
  it('exposes the scaffold_* and theme review tools, each with an inputSchema', async () => {
    const { tools } = await client.listTools()
    const names = tools.map((t) => t.name).sort()
    expect(names).toEqual([
      'bake_plan',
      'capture_screenshots',
      'detect_theme_type',
      'review_theme',
      'scaffold_block',
      'scaffold_component',
      'scaffold_part',
      'scaffold_pattern',
      'scaffold_template',
    ])
    for (const tool of tools) {
      expect(tool.inputSchema).toBeDefined()
      expect(tool.inputSchema.type).toBe('object')
    }
  })

  it('negotiates the latest protocol version', async () => {
    // Read the version the server actually negotiated, captured from the
    // client transport's setProtocolVersion callback during connect().
    const { negotiatedVersion } = await connect()
    expect(negotiatedVersion).toBe(LATEST_PROTOCOL_VERSION)
    // Constant tripwire: fails loudly if the bundled SDK's latest version drifts.
    expect(LATEST_PROTOCOL_VERSION).toBe('2025-11-25')
  })

  it('scaffold_block writes block files and reports them in structuredContent', async () => {
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_block',
      arguments: { targetDir, name: 'hero', namespace: 'strata-basic' },
    })

    const written = (result.structuredContent as { written: string[] }).written
    const blockJsonPath = 'src/blocks/hero/block.json'
    expect(written).toContain(blockJsonPath)
    expect(written).toContain('src/blocks/hero/render.php')

    const onDisk = JSON.parse(await readFile(join(targetDir, blockJsonPath), 'utf8'))
    expect(onDisk.name).toBe('strata-basic/hero')
  })

  it.each([
    [{ js: true }, ['index.js', 'edit.jsx', 'render.php'], ['index.tsx']],
    [{ static: true }, ['save.tsx', 'index.tsx'], ['render.php']],
    [{ interactive: true }, ['view.ts', 'render.php'], []],
    [{ viewScript: true }, ['view.ts', 'render.php'], []],
    [
      { phpOnly: true, attributes: ['title:string', 'count:integer'] },
      ['block.json', 'render.php', 'style.css'],
      ['index.tsx', 'edit.tsx'],
    ],
  ])('scaffold_block writes the %j variant', async (variant, present, absent) => {
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_block',
      arguments: { targetDir, name: 'hero', namespace: 'strata-basic', ...variant },
    })
    expect(result.isError).toBeFalsy()

    const written = (result.structuredContent as { written: string[] }).written
    for (const file of present) expect(written).toContain(`src/blocks/hero/${file}`)
    for (const file of absent) expect(written).not.toContain(`src/blocks/hero/${file}`)
  })

  it('scaffold_block passes viewScriptModule and attributes into block.json', async () => {
    const interactiveDir = await tempDir()
    await client.callTool({
      name: 'scaffold_block',
      arguments: {
        targetDir: interactiveDir,
        name: 'hero',
        namespace: 'strata-basic',
        interactive: true,
      },
    })
    const interactive = JSON.parse(
      await readFile(join(interactiveDir, 'src/blocks/hero/block.json'), 'utf8')
    )
    expect(interactive.viewScriptModule).toBeDefined()

    const phpOnlyDir = await tempDir()
    await client.callTool({
      name: 'scaffold_block',
      arguments: {
        targetDir: phpOnlyDir,
        name: 'hero',
        namespace: 'strata-basic',
        phpOnly: true,
        attributes: ['title:string'],
      },
    })
    const phpOnly = JSON.parse(
      await readFile(join(phpOnlyDir, 'src/blocks/hero/block.json'), 'utf8')
    )
    expect(phpOnly.attributes).toEqual({ title: { type: 'string' } })
    expect(phpOnly.editorScript).toBeUndefined()
  })

  it.each([
    [{ interactive: true, static: true }, /cannot be static/],
    [{ phpOnly: true, js: true }, /--php-only cannot be combined/],
    [{ attributes: ['title:string'] }, /--attr is only for --php-only/],
  ])('scaffold_block refuses %j and writes nothing', async (variant, message) => {
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_block',
      arguments: { targetDir, name: 'hero', namespace: 'strata-basic', ...variant },
    })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toMatch(message)
    await expect(readFile(join(targetDir, 'src/blocks/hero/block.json'), 'utf8')).rejects.toThrow()
  })

  it('scaffold_component writes the PHP component file', async () => {
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_component',
      arguments: { targetDir, name: 'Analytics', namespace: 'StrataBasic', type: 'feature' },
    })

    const written = (result.structuredContent as { written: string[] }).written
    const expectedPath = 'inc/Components/Analytics.php'
    expect(written).toContain(expectedPath)
    const onDisk = await readFile(join(targetDir, expectedPath), 'utf8')
    expect(onDisk).toContain('class Analytics')
  })

  it('scaffold_template writes the FSE template file', async () => {
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_template',
      arguments: { targetDir, name: 'About', type: 'page', themeSlug: 'strata-basic' },
    })

    const written = (result.structuredContent as { written: string[] }).written
    const expectedPath = 'templates/about.html'
    expect(written).toContain(expectedPath)
    await expect(readFile(join(targetDir, expectedPath), 'utf8')).resolves.toContain('wp:')
  })

  it('scaffold_template registers a template editors choose in theme.json', async () => {
    const targetDir = await tempDir()
    await writeFile(join(targetDir, 'theme.json'), '{\n  "version": 3\n}\n', 'utf8')
    const result = await client.callTool({
      name: 'scaffold_template',
      arguments: { targetDir, name: 'Landing', type: 'page' },
    })

    const written = (result.structuredContent as { written: string[] }).written
    expect(written).toEqual(['templates/landing.html', 'theme.json'])
    const themeJson = JSON.parse(await readFile(join(targetDir, 'theme.json'), 'utf8'))
    expect(themeJson.customTemplates).toEqual([
      { name: 'landing', title: 'Landing', postTypes: ['page'] },
    ])
  })

  it('scaffold_part writes a block template part and registers it in theme.json', async () => {
    const targetDir = await tempDir()
    await writeFile(join(targetDir, 'theme.json'), '{\n  "version": 3\n}\n', 'utf8')
    const result = await client.callTool({
      name: 'scaffold_part',
      arguments: { targetDir, name: 'Sidebar', type: 'sidebar' },
    })

    const written = (result.structuredContent as { written: string[] }).written
    expect(written).toEqual(['parts/sidebar.html', 'theme.json'])
    await expect(readFile(join(targetDir, 'parts/sidebar.html'), 'utf8')).resolves.toContain(
      '<!-- wp:group'
    )
    const themeJson = JSON.parse(await readFile(join(targetDir, 'theme.json'), 'utf8'))
    expect(themeJson.templateParts).toEqual([
      { name: 'sidebar', title: 'Sidebar', area: 'uncategorized' },
    ])
  })

  it('scaffold_pattern writes patterns/<slug>.php in the text domain', async () => {
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_pattern',
      arguments: {
        targetDir,
        name: 'Newsletter Signup',
        textDomain: 'my-theme',
        categories: ['call-to-action'],
        inserter: false,
      },
    })

    expect((result.structuredContent as { written: string[] }).written).toEqual([
      'patterns/newsletter-signup.php',
    ])
    const content = await readFile(join(targetDir, 'patterns/newsletter-signup.php'), 'utf8')
    expect(content).toContain(' * Slug: my-theme/newsletter-signup\n')
    expect(content).toContain(' * Inserter: no\n')
    expect(content).toContain("esc_html_e( 'Newsletter Signup', 'my-theme' )")
  })

  it('scaffold_pattern refuses an invalid text domain or an existing pattern', async () => {
    const targetDir = await tempDir()
    const bad = await client.callTool({
      name: 'scaffold_pattern',
      arguments: { targetDir, name: 'Hero', textDomain: "x', 'y" },
    })
    expect(bad.isError).toBe(true)

    await mkdir(join(targetDir, 'patterns'))
    await writeFile(join(targetDir, 'patterns/hero.php'), 'mine', 'utf8')
    const clash = await client.callTool({
      name: 'scaffold_pattern',
      arguments: { targetDir, name: 'Hero', textDomain: 'my-theme' },
    })
    expect(clash.isError).toBe(true)
    await expect(readFile(join(targetDir, 'patterns/hero.php'), 'utf8')).resolves.toBe('mine')
  })

  it('scaffold_part writes only the part when the theme has no theme.json', async () => {
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_part',
      arguments: { targetDir, name: 'Site Header', type: 'header' },
    })

    const written = (result.structuredContent as { written: string[] }).written
    expect(written).toEqual(['parts/site-header.html'])
  })

  it('refuses to overwrite existing files and writes nothing, unless force is true', async () => {
    const targetDir = await tempDir()
    const args = { targetDir, name: 'hero', namespace: 'strata-basic' }
    const first = await client.callTool({ name: 'scaffold_block', arguments: args })
    expect(first.isError).toBeFalsy()

    const renderPath = join(targetDir, 'src/blocks/hero/render.php')
    await writeFile(renderPath, '<?php // edited', 'utf8')

    const again = await client.callTool({ name: 'scaffold_block', arguments: args })
    expect(again.isError).toBe(true)
    const text = (again.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(text).toMatch(/Refusing to overwrite/)
    expect(text).toContain('src/blocks/hero/render.php')
    expect(text).toContain('force: true')
    await expect(readFile(renderPath, 'utf8')).resolves.toBe('<?php // edited')

    const forced = await client.callTool({
      name: 'scaffold_block',
      arguments: { ...args, force: true },
    })
    expect(forced.isError).toBeFalsy()
    await expect(readFile(renderPath, 'utf8')).resolves.not.toBe('<?php // edited')
  })

  it('scaffold_part refuses an existing part but still edits an existing theme.json', async () => {
    const targetDir = await tempDir()
    await writeFile(join(targetDir, 'theme.json'), '{\n  "version": 3\n}\n', 'utf8')
    await mkdir(join(targetDir, 'parts'))
    await writeFile(join(targetDir, 'parts/sidebar.html'), 'mine', 'utf8')
    const result = await client.callTool({
      name: 'scaffold_part',
      arguments: { targetDir, name: 'Sidebar', type: 'sidebar' },
    })
    expect(result.isError).toBe(true)
    const text = (result.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(text).toContain('parts/sidebar.html')
    expect(text).not.toContain('  theme.json')
    await expect(readFile(join(targetDir, 'parts/sidebar.html'), 'utf8')).resolves.toBe('mine')
    await expect(readFile(join(targetDir, 'theme.json'), 'utf8')).resolves.toBe(
      '{\n  "version": 3\n}\n'
    )
  })

  it('refuses a targetDir outside STRATAWP_MCP_ROOT', async () => {
    process.env['STRATAWP_MCP_ROOT'] = await tempDir()
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_template',
      arguments: { targetDir, name: 'About', type: 'page', themeSlug: 'strata-basic' },
    })
    expect(result.isError).toBe(true)
    const text = (result.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(text).toMatch(/outside the workspace root/)
    await expect(readFile(join(targetDir, 'templates/about.html'), 'utf8')).rejects.toThrow()
  })

  describe('symlinks inside targetDir', () => {
    let root: string
    let outside: string
    beforeEach(async () => {
      root = await tempDir()
      outside = await tempDir()
      process.env['STRATAWP_MCP_ROOT'] = root
    })

    it('refuses a directory symlink that leaves the root and writes nothing', async () => {
      const targetDir = join(root, 'theme')
      await mkdir(targetDir)
      await symlink(outside, join(targetDir, 'src'))
      const result = await client.callTool({
        name: 'scaffold_block',
        arguments: { targetDir, name: 'hero', namespace: 'strata-basic' },
      })
      expect(result.isError).toBe(true)
      expect((result.content as Array<{ text: string }>)[0]?.text).toContain(
        'Refusing to follow the symlink "src"'
      )
      await expect(readFile(join(outside, 'blocks/hero/block.json'), 'utf8')).rejects.toThrow()
    })

    it('refuses a dangling symlink at the file path', async () => {
      const targetDir = join(root, 'theme')
      await mkdir(join(targetDir, 'templates'), { recursive: true })
      await symlink(join(outside, 'about.html'), join(targetDir, 'templates/about.html'))
      const result = await client.callTool({
        name: 'scaffold_template',
        arguments: {
          targetDir,
          name: 'About',
          type: 'page',
          themeSlug: 'strata-basic',
          force: true,
        },
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result.content)).toMatch(/does not resolve/)
      await expect(readFile(join(outside, 'about.html'), 'utf8')).rejects.toThrow()
    })

    it('follows a symlink that stays inside the root', async () => {
      const targetDir = join(root, 'theme')
      await mkdir(join(root, 'shared-src'), { recursive: true })
      await mkdir(targetDir)
      await symlink(join(root, 'shared-src'), join(targetDir, 'src'))
      const result = await client.callTool({
        name: 'scaffold_block',
        arguments: { targetDir, name: 'hero', namespace: 'strata-basic' },
      })
      expect(result.isError).toBeFalsy()
      await expect(
        readFile(join(root, 'shared-src/blocks/hero/block.json'), 'utf8')
      ).resolves.toContain('hero')
    })

    it('scaffold_part refuses a theme.json symlink that leaves the root, before reading it', async () => {
      const targetDir = join(root, 'theme')
      await mkdir(targetDir)
      await writeFile(join(outside, 'theme.json'), '{\n  "version": 3\n}\n', 'utf8')
      await symlink(join(outside, 'theme.json'), join(targetDir, 'theme.json'))
      const result = await client.callTool({
        name: 'scaffold_part',
        arguments: { targetDir, name: 'Sidebar', type: 'sidebar' },
      })
      expect(result.isError).toBe(true)
      expect((result.content as Array<{ text: string }>)[0]?.text).toContain(
        'Refusing to follow the symlink "theme.json"'
      )
      await expect(readFile(join(outside, 'theme.json'), 'utf8')).resolves.toBe(
        '{\n  "version": 3\n}\n'
      )
      await expect(readFile(join(targetDir, 'parts/sidebar.html'), 'utf8')).rejects.toThrow()
    })

    it('scaffold_part checks the root before reading theme.json', async () => {
      // A directory named theme.json makes any read fail with EISDIR, so the
      // refusal below proves the confinement check came first.
      await mkdir(join(outside, 'theme.json'))
      const result = await client.callTool({
        name: 'scaffold_part',
        arguments: { targetDir: outside, name: 'Sidebar', type: 'sidebar' },
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result.content)).toMatch(/outside the workspace root/)
    })
  })

  it('refuses a targetDir that climbs out of the root with ..', async () => {
    const root = await tempDir()
    process.env['STRATAWP_MCP_ROOT'] = root
    const result = await client.callTool({
      name: 'scaffold_component',
      arguments: {
        targetDir: join(root, '..', 'elsewhere'),
        name: 'Analytics',
        namespace: 'StrataBasic',
        type: 'feature',
      },
    })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toMatch(/outside the workspace root/)
  })

  it('uses the working directory as the root when STRATAWP_MCP_ROOT is unset', async () => {
    delete process.env['STRATAWP_MCP_ROOT']
    const targetDir = await tempDir()
    const result = await client.callTool({
      name: 'scaffold_block',
      arguments: { targetDir, name: 'hero', namespace: 'strata-basic' },
    })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toContain(process.cwd())
  })

  // The McpServer validates input against the tool's Zod inputSchema and, on
  // failure, returns a tool result with `isError: true` (rather than rejecting
  // the JSON-RPC call). We assert on that error result.
  it('returns an error result when a required field (targetDir) is missing', async () => {
    const result = await client.callTool({
      name: 'scaffold_block',
      arguments: { name: 'hero', namespace: 'strata-basic' },
    })
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toBeUndefined()
    const text = (result.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(text).toContain('targetDir')
  })

  it('returns an error result when targetDir is the wrong type', async () => {
    const result = await client.callTool({
      name: 'scaffold_block',
      // targetDir must be a string
      arguments: { targetDir: 123, name: 'hero', namespace: 'strata-basic' },
    })
    expect(result.isError).toBe(true)
    const text = (result.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(text).toContain('targetDir')
  })
})

describe('@stratawp/mcp component catalog resources', () => {
  let resourceClient: Client

  beforeEach(async () => {
    const connected = await connect(BASIC_THEME_DIR)
    resourceClient = connected.client
  })

  afterEach(async () => {
    await resourceClient.close()
  })

  it('listResources includes the stratawp://components catalog resource', async () => {
    const { resources } = await resourceClient.listResources()
    const uris = resources.map((r) => r.uri)
    expect(uris).toContain('stratawp://components')
  })

  it('reading stratawp://components returns valid JSON that parses to a non-empty array', async () => {
    const result = await resourceClient.readResource({ uri: 'stratawp://components' })
    expect(result.contents).toHaveLength(1)
    const content = result.contents[0]
    expect(content.uri).toBe('stratawp://components')
    expect(content.mimeType).toBe('application/json')
    // Narrow the union: our handler always sets `text`, not `blob`.
    if (!('text' in content)) throw new Error('Expected text content from catalog resource')
    const parsed = JSON.parse(content.text)
    expect(Array.isArray(parsed)).toBe(true)
    // basic-theme has blocks, patterns, and parts — expect at least one component.
    expect((parsed as unknown[]).length).toBeGreaterThan(0)
  })

  it('each component in the catalog has the required fields (id, name, title, type, path)', async () => {
    const result = await resourceClient.readResource({ uri: 'stratawp://components' })
    const raw = result.contents[0]
    if (!('text' in raw)) throw new Error('Expected text content from catalog resource')
    const components = JSON.parse(raw.text) as Array<{
      id: string
      name: string
      title: string
      type: string
      path: string
    }>
    for (const c of components) {
      expect(c).toHaveProperty('id')
      expect(c).toHaveProperty('name')
      expect(c).toHaveProperty('title')
      expect(c).toHaveProperty('type')
      expect(c).toHaveProperty('path')
    }
  })

  it('listResources also includes resource templates for component-by-id and component-source', async () => {
    // ResourceTemplate entries show up in listResources once a list callback provides them.
    // Both templates supply a list callback that returns one entry per discovered component.
    const { resources } = await resourceClient.listResources()
    const uris = resources.map((r) => r.uri)
    // At least one component URI matching the template should appear.
    const hasComponentById = uris.some(
      (u) => u.startsWith('stratawp://components/') && !u.endsWith('/source')
    )
    const hasComponentSource = uris.some((u) => u.endsWith('/source'))
    expect(hasComponentById).toBe(true)
    expect(hasComponentSource).toBe(true)
  })

  it('source of a block component returns its block.json (dir-based path resolves to the contract)', async () => {
    const catalog = await resourceClient.readResource({ uri: 'stratawp://components' })
    const raw = catalog.contents[0]
    if (!('text' in raw)) throw new Error('Expected text content from catalog resource')
    const components = JSON.parse(raw.text as string) as Array<{ id: string; type: string }>
    const block = components.find((c) => c.type === 'block')
    expect(block, 'basic-theme should expose at least one block').toBeTruthy()

    const src = await resourceClient.readResource({
      uri: `stratawp://components/${encodeURIComponent(block!.id)}/source`,
    })
    const content = src.contents[0]
    if (!('text' in content)) throw new Error('Expected text content from source resource')
    // A block's path is a directory; the handler surfaces block.json (the canonical contract),
    // not an EISDIR placeholder.
    expect(content.text as string).toContain('apiVersion')
    expect(content.text as string).not.toContain('Unable to read source file')
  })
})

// ---------------------------------------------------------------------------
// JSON-Schema dialect tripwire
// ---------------------------------------------------------------------------
// Asserts the emitted inputSchema for scaffold_block declares draft-07.
// If zod or the SDK ever silently switches dialect the test fails loudly.

describe('@stratawp/mcp tool schema dialect', () => {
  it('scaffold_block inputSchema declares JSON Schema draft-07', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    const server = createServer()
    const dialectClient = new Client({ name: 'dialect-test-client', version: '0.0.0' })
    await Promise.all([server.connect(serverTransport), dialectClient.connect(clientTransport)])

    try {
      const { tools } = await dialectClient.listTools()
      const scaffoldBlock = tools.find((t) => t.name === 'scaffold_block')
      expect(scaffoldBlock, 'scaffold_block must be registered').toBeDefined()

      // Tripwire: the $schema value must remain draft-07.
      // If this assertion fails after a zod/SDK upgrade, update the snapshot
      // and this test together so the change is intentional and visible in review.
      const schema = scaffoldBlock!.inputSchema as { $schema?: string }
      expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#')
    } finally {
      await dialectClient.close()
    }
  })
})

// ---------------------------------------------------------------------------
// stdout-hygiene test
// ---------------------------------------------------------------------------
// Spawns the built bin, sends a valid JSON-RPC initialize request, and asserts
// that every non-empty line on stdout parses as JSON (no stray console.log).
//
// BUILD DEPENDENCY: This test requires `packages/mcp/dist/index.js` to exist.
// Run `pnpm --filter @stratawp/mcp build` before running tests, or rely on
// the turbo pipeline which builds before test.

describe('@stratawp/mcp built bin stdout hygiene', () => {
  it('every stdout line from the bin is valid JSON (no stray console.log)', async () => {
    const { spawn } = await import('node:child_process')

    // A minimal MCP initialize request (protocol 2025-11-25).
    const initRequest =
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'hygiene-test', version: '0.0.0' },
        },
      }) + '\n'

    const stdoutLines = await new Promise<string[]>((resolve, reject) => {
      const child = spawn(process.execPath, [DIST_BIN], {
        stdio: ['pipe', 'pipe', 'pipe'],
      })

      const lines: string[] = []
      let stdout = ''

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString()
        // Collect complete lines as they arrive.
        const parts = stdout.split('\n')
        // The last part may be incomplete; keep it in the buffer.
        stdout = parts.pop() ?? ''
        for (const line of parts) {
          if (line.trim()) lines.push(line)
        }
      })

      child.stderr.on('data', () => {
        // Ignore stderr — diagnostics are expected there.
      })

      child.on('error', reject)

      // Write the initialize request then wait up to 3 seconds for a response.
      child.stdin.write(initRequest)

      const timer = setTimeout(() => {
        child.kill()
        if (stdout.trim()) lines.push(stdout.trim())
        resolve(lines)
      }, 3000)

      // Resolve early on the first complete JSON-RPC response line, then kill.
      child.stdout.on('data', () => {
        const allLines = (stdout + lines.join('\n')).split('\n').filter(Boolean)
        if (allLines.length > 0) {
          clearTimeout(timer)
          child.kill()
          if (stdout.trim()) lines.push(stdout.trim())
          resolve(lines)
        }
      })
    })

    expect(stdoutLines.length).toBeGreaterThan(0)

    for (const line of stdoutLines) {
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        throw new Error(
          `stdout line is not valid JSON — stray console.log?\nLine: ${JSON.stringify(line)}`
        )
      }
      expect(parsed).toBeTruthy()
    }
  })
})

describe('@stratawp/mcp theme review tools', () => {
  it('review_theme returns a structured report with zero errors for the basic-theme example', async () => {
    const result = await client.callTool({
      name: 'review_theme',
      arguments: { themeDir: BASIC_THEME_DIR },
    })
    expect(result.isError).toBeFalsy()
    const report = result.structuredContent as {
      themeType: string
      passed: boolean
      summary: { errors: number }
      findings: unknown[]
      coreBlocks: { source: string; version: string }
      disclaimer: string
    }
    expect(report.summary.errors).toBe(0)
    expect(report.coreBlocks.source).toBe('@wordpress/block-library')
    expect(report.coreBlocks.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(report.passed).toBe(true)
    expect(report.themeType).toBe('block')
    expect(Array.isArray(report.findings)).toBe(true)
    expect(report.disclaimer).toContain('approximates')
  })

  it('review_theme with strict fails when warnings exist', async () => {
    // The shipped example is warning-free, so make exactly one warning on a copy.
    const dir = await mkdtemp(join(tmpdir(), 'review-strict-'))
    try {
      const copy = join(dir, 'basic-theme')
      await cp(BASIC_THEME_DIR, copy, {
        recursive: true,
        filter: (src) => !/[\\/](node_modules|vendor|dist)([\\/]|$)/.test(src),
      })
      await rm(join(copy, 'readme.txt'))
      type Report = {
        passed: boolean
        summary: { errors: number; warnings: number }
      }
      const strict = await client.callTool({
        name: 'review_theme',
        arguments: { themeDir: copy, strict: true },
      })
      const strictReport = strict.structuredContent as Report
      expect(strictReport.summary.errors).toBe(0)
      expect(strictReport.summary.warnings).toBe(1)
      expect(strictReport.passed).toBe(false)

      const lenient = await client.callTool({
        name: 'review_theme',
        arguments: { themeDir: copy },
      })
      expect((lenient.structuredContent as Report).passed).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('review_theme returns an error result for a missing directory', async () => {
    const result = await client.callTool({
      name: 'review_theme',
      arguments: { themeDir: '/definitely/not/a/theme' },
    })
    expect(result.isError).toBe(true)
    const text = (result.content as Array<{ text: string }>)[0]?.text ?? ''
    expect(text).toContain('Theme directory not found')
  })

  it('detect_theme_type reports the type and its source', async () => {
    const result = await client.callTool({
      name: 'detect_theme_type',
      arguments: { themeDir: BASIC_THEME_DIR },
    })
    expect(result.structuredContent).toEqual({ themeType: 'block', typeSource: 'detected' })
  })

  it('review_theme rejects a themeDir of the wrong type', async () => {
    const result = await client.callTool({ name: 'review_theme', arguments: { themeDir: 42 } })
    expect(result.isError).toBe(true)
  })
})

describe('@stratawp/mcp capture_screenshots tool', () => {
  const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
  const shot = (route: string, width: number, name: string) => ({ route, width, name, png: PNG })

  function fakeDeps(result: {
    shots: ReturnType<typeof shot>[]
    failures: Array<{ route: string; width: number; message: string }>
  }) {
    const calls: unknown[] = []
    const deps: ToolDeps = {
      capturePages: async (options) => {
        calls.push(options)
        return result
      },
    }
    return { deps, calls }
  }

  it('returns image content (valid base64 PNG) plus structured results', async () => {
    const { deps, calls } = fakeDeps({ shots: [shot('/', 1280, 'home-1280.png')], failures: [] })
    const { client } = await connect(undefined, deps)
    const res = await client.callTool({
      name: 'capture_screenshots',
      arguments: { baseUrl: 'http://localhost:8888', routes: ['/'], widths: [1280] },
    })
    expect(res.isError).toBeFalsy()
    expect(calls).toHaveLength(1)
    const images = (
      res.content as Array<{ type: string; data?: string; mimeType?: string }>
    ).filter((block) => block.type === 'image')
    expect(images).toHaveLength(1)
    expect(images[0]?.mimeType).toBe('image/png')
    expect(Array.from(Buffer.from(images[0]?.data ?? '', 'base64'))).toEqual(Array.from(PNG))
    expect(res.structuredContent).toEqual({
      captured: [{ route: '/', width: 1280, name: 'home-1280.png', bytes: PNG.byteLength }],
      failures: [],
    })
  })

  it('uses the documented defaults (home and 404 at 1280 and 390 = 4 images)', async () => {
    const { deps, calls } = fakeDeps({ shots: [shot('/', 1280, 'home-1280.png')], failures: [] })
    const { client } = await connect(undefined, deps)
    await client.callTool({
      name: 'capture_screenshots',
      arguments: { baseUrl: 'http://localhost:8888' },
    })
    expect(calls[0]).toEqual({
      baseUrl: 'http://localhost:8888',
      routes: ['/', '/this-page-does-not-exist-404/'],
      widths: [1280, 390],
    })
  })

  it('treats a partial failure as a result, listing the failure', async () => {
    const failure = { route: '/blog', width: 1280, message: 'timeout' }
    const { deps } = fakeDeps({ shots: [shot('/', 1280, 'home-1280.png')], failures: [failure] })
    const { client } = await connect(undefined, deps)
    const res = await client.callTool({
      name: 'capture_screenshots',
      arguments: { baseUrl: 'http://localhost:8888', routes: ['/', '/blog'], widths: [1280] },
    })
    expect(res.isError).toBeFalsy()
    expect((res.structuredContent as { failures: unknown[] }).failures).toEqual([failure])
  })

  it('returns an error result when every capture failed', async () => {
    const failure = { route: '/', width: 1280, message: 'timeout' }
    const { deps } = fakeDeps({ shots: [], failures: [failure] })
    const { client } = await connect(undefined, deps)
    const res = await client.callTool({
      name: 'capture_screenshots',
      arguments: { baseUrl: 'http://localhost:8888', routes: ['/'], widths: [1280] },
    })
    expect(res.isError).toBe(true)
    expect(JSON.stringify(res.content)).toMatch(/FAILED \/ at 1280px: timeout/)
  })

  it.each([
    ['more than 2 widths', { routes: ['/'], widths: [1280, 768, 390] }, /at most 2 widths/],
    [
      'more than 6 images',
      { routes: ['/a', '/b', '/c', '/d'], widths: [1280, 390] },
      /at most 6 screenshots/,
    ],
    ['a full-URL route', { routes: ['https://evil.example/'] }, /not a site path/],
    ['a protocol-relative route', { routes: ['//evil.example/'] }, /not a site path/],
    ['a bad width', { widths: [50] }, /is not a width/],
  ])('rejects %s without capturing', async (_label, extra, message) => {
    const { deps, calls } = fakeDeps({ shots: [], failures: [] })
    const { client } = await connect(undefined, deps)
    const res = await client.callTool({
      name: 'capture_screenshots',
      arguments: { baseUrl: 'http://localhost:8888', ...extra },
    })
    expect(res.isError).toBe(true)
    expect(JSON.stringify(res.content)).toMatch(message)
    expect(calls).toHaveLength(0)
  })

  it.each(['file:///etc/passwd', 'http://user:pw@localhost:8888', 'not a url'])(
    'rejects the baseUrl %s without capturing',
    async (baseUrl) => {
      const { deps, calls } = fakeDeps({ shots: [], failures: [] })
      const { client } = await connect(undefined, deps)
      const res = await client.callTool({ name: 'capture_screenshots', arguments: { baseUrl } })
      expect(res.isError).toBe(true)
      expect(calls).toHaveLength(0)
    }
  )

  it('returns an error result when capture itself throws (site down)', async () => {
    const { client } = await connect(undefined, {
      capturePages: async () => {
        throw new Error('StrataWP screenshots: http://localhost:8888 is not reachable')
      },
    })
    const res = await client.callTool({
      name: 'capture_screenshots',
      arguments: { baseUrl: 'http://localhost:8888' },
    })
    expect(res.isError).toBe(true)
    expect(JSON.stringify(res.content)).toMatch(/is not reachable/)
  })
})

describe('@stratawp/mcp bake_plan tool', () => {
  const snapshot = {
    readerVersion: 2 as const,
    styleVariation: null,
    fonts: [],
    site: { homeUrl: 'https://example.com', wpVersion: '6.7', activeStylesheet: 'demo' },
    theme: 'demo',
    templates: [],
    globalStyles: null,
    navigation: [],
    syncedPatterns: [],
    otherThemes: [],
  }

  async function themeWith(environments: Record<string, unknown>): Promise<string> {
    const dir = join(await tempDir(), 'demo')
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, '.stratawp-deploy.json'),
      JSON.stringify({ version: '1.0', environments, defaults: {} })
    )
    await writeFile(join(dir, 'style.css'), '/*\nTheme Name: Demo\n*/\n')
    return dir
  }

  it('returns the plan for a local environment', async () => {
    const themeDir = await themeWith({ local: { type: 'local', wpCli: 'wp' } })
    const slugs: string[] = []
    const { client } = await connect(undefined, {
      readSite: async (_env, slug) => {
        slugs.push(slug)
        return snapshot
      },
    })
    const res = await client.callTool({
      name: 'bake_plan',
      arguments: { themeDir, environment: 'local', only: ['templates'] },
    })
    expect(res.isError).toBeFalsy()
    expect(slugs).toEqual(['demo'])
    const plan = res.structuredContent as { driftCount: number; environment: string }
    expect(plan.driftCount).toBe(0)
    expect(plan.environment).toBe('local')
    expect((res.content as Array<{ text: string }>)[0]?.text).toContain('local')
  })

  it('lists unsynced patterns as not baked', async () => {
    const themeDir = await themeWith({ local: { type: 'local', wpCli: 'wp' } })
    const { client } = await connect(undefined, {
      readSite: async () => ({
        ...snapshot,
        unsyncedPatterns: [{ id: 12, slug: 'pricing', title: 'Pricing' }],
      }),
    })
    const res = await client.callTool({
      name: 'bake_plan',
      arguments: { themeDir, environment: 'local' },
    })
    expect(res.isError).toBeFalsy()
    const plan = res.structuredContent as { notBaked: unknown[] }
    expect(plan.notBaked).toEqual([
      {
        kind: 'unsynced-pattern',
        title: 'Pricing',
        reason: 'unsynced pattern: copy it into patterns/ by hand, or make it synced',
      },
    ])
    expect((res.content as Array<{ text: string }>)[0]?.text).toContain(
      'pattern "Pricing" → not baked: unsynced pattern'
    )
  })

  it.each(['ssh', 'sftp'])('refuses %s environments without reading the site', async (type) => {
    const themeDir = await themeWith({
      prod: { type, host: 'example.com', username: 'u', remotePath: '/x' },
    })
    let called = 0
    const { client } = await connect(undefined, {
      readSite: async () => {
        called++
        return snapshot
      },
    })
    const res = await client.callTool({
      name: 'bake_plan',
      arguments: { themeDir, environment: 'prod' },
    })
    expect(res.isError).toBe(true)
    expect((res.content as Array<{ text: string }>)[0]?.text).toMatch(
      /only reads local environments/
    )
    expect(called).toBe(0)
  })

  it('fails on a malformed manifest before reading the site', async () => {
    const themeDir = await themeWith({ local: { type: 'local', wpCli: 'wp' } })
    await writeFile(join(themeDir, '.stratawp-bake.json'), '{nope')
    let called = 0
    const { client } = await connect(undefined, {
      readSite: async () => {
        called++
        return snapshot
      },
    })
    const res = await client.callTool({
      name: 'bake_plan',
      arguments: { themeDir, environment: 'local' },
    })
    expect(res.isError).toBe(true)
    expect((res.content as Array<{ text: string }>)[0]?.text).toMatch(/stratawp-bake\.json/)
    expect(called).toBe(0)
  })

  it('validates the plan output for a real template item', async () => {
    const themeDir = await themeWith({ local: { type: 'local', wpCli: 'wp' } })
    const { client } = await connect(undefined, {
      readSite: async () => ({
        ...snapshot,
        templates: [
          {
            type: 'wp_template' as const,
            slug: 'home',
            title: 'Home',
            content: '<!-- wp:html --><a href="https://example.com/about">x</a><!-- /wp:html -->',
            modifiedGmt: '2026-11-20T12:00:00Z',
            area: null,
            origin: null,
            plugin: null,
          },
        ],
      }),
    })
    const res = await client.callTool({
      name: 'bake_plan',
      arguments: { themeDir, environment: 'local' },
    })
    expect(res.isError).toBeFalsy()
    const plan = res.structuredContent as { items: Array<{ key: string }> }
    expect(plan.items.map((i) => i.key)).toEqual(['template:home'])
  })

  describe('WP-CLI command allowlist', () => {
    async function planWith(wpCli: string) {
      const themeDir = await themeWith({ local: { type: 'local', wpCli } })
      let called = 0
      const { client } = await connect(undefined, {
        readSite: async () => {
          called++
          return snapshot
        },
      })
      const res = await client.callTool({
        name: 'bake_plan',
        arguments: { themeDir, environment: 'local' },
      })
      return { res, called }
    }

    it.each(['npx wp-env run cli wp', '/usr/local/bin/wp', './wp', 'wp --require=evil.php'])(
      'refuses "%s" by default without reading the site',
      async (wpCli) => {
        const { res, called } = await planWith(wpCli)
        expect(res.isError).toBe(true)
        const text = (res.content as Array<{ text: string }>)[0]?.text ?? ''
        expect(text).toContain('STRATAWP_MCP_ALLOWED_WP_CLI')
        expect(text).toContain(wpCli)
        expect(called).toBe(0)
      }
    )

    it('runs a command listed in STRATAWP_MCP_ALLOWED_WP_CLI', async () => {
      process.env['STRATAWP_MCP_ALLOWED_WP_CLI'] = '/opt/wp/bin/wp, npx  wp-env run cli wp'
      const { res, called } = await planWith('npx wp-env run cli wp')
      expect(res.isError).toBeFalsy()
      expect(called).toBe(1)
    })
  })

  describe('workspace confinement', () => {
    let root: string
    let outside: string
    beforeEach(async () => {
      root = await tempDir()
      outside = await tempDir()
      process.env['STRATAWP_MCP_ROOT'] = root
    })

    async function themeIn(dir: string, environments: Record<string, unknown>): Promise<string> {
      const themeDir = join(dir, 'demo')
      await mkdir(themeDir, { recursive: true })
      await writeFile(
        join(themeDir, '.stratawp-deploy.json'),
        JSON.stringify({ version: '1.0', environments, defaults: {} })
      )
      await writeFile(join(themeDir, 'style.css'), '/*\nTheme Name: Demo\n*/\n')
      return themeDir
    }

    async function plan(themeDir: string) {
      const paths: Array<string | undefined> = []
      const { client } = await connect(undefined, {
        readSite: async (env) => {
          paths.push(env.wpPath)
          return snapshot
        },
      })
      const res = await client.callTool({
        name: 'bake_plan',
        arguments: { themeDir, environment: 'local' },
      })
      return { res, paths, text: (res.content as Array<{ text: string }>)[0]?.text ?? '' }
    }

    it('refuses a themeDir outside the workspace root', async () => {
      const themeDir = await themeIn(outside, { local: { type: 'local', wpCli: 'wp' } })
      const { res, paths, text } = await plan(themeDir)
      expect(res.isError).toBe(true)
      expect(text).toMatch(/outside the workspace root/)
      expect(paths).toEqual([])
    })

    it('refuses a themeDir symlink inside the root that points outside it', async () => {
      const real = await themeIn(outside, { local: { type: 'local', wpCli: 'wp' } })
      const link = join(root, 'demo')
      await symlink(real, link)
      const { res, paths, text } = await plan(link)
      expect(res.isError).toBe(true)
      expect(text).toMatch(/outside the workspace root/)
      expect(paths).toEqual([])
    })

    it('refuses a wpPath outside the workspace root', async () => {
      const themeDir = await themeIn(root, {
        local: { type: 'local', wpCli: 'wp', wpPath: outside },
      })
      const { res, paths, text } = await plan(themeDir)
      expect(res.isError).toBe(true)
      expect(text).toContain('STRATAWP_MCP_ALLOWED_WP_PATHS')
      expect(paths).toEqual([])
    })

    it('refuses a wpPath that climbs out with ..', async () => {
      const themeDir = await themeIn(root, {
        local: { type: 'local', wpCli: 'wp', wpPath: join(root, '..') },
      })
      const { res, paths } = await plan(themeDir)
      expect(res.isError).toBe(true)
      expect(paths).toEqual([])
    })

    it('refuses a wpPath symlink inside the root that points outside it', async () => {
      const link = join(root, 'site')
      await symlink(outside, link)
      const themeDir = await themeIn(root, { local: { type: 'local', wpCli: 'wp', wpPath: link } })
      const { res, paths } = await plan(themeDir)
      expect(res.isError).toBe(true)
      expect(paths).toEqual([])
    })

    it('refuses a wpPath that does not exist', async () => {
      const themeDir = await themeIn(root, {
        local: { type: 'local', wpCli: 'wp', wpPath: join(root, 'missing') },
      })
      const { res, text, paths } = await plan(themeDir)
      expect(res.isError).toBe(true)
      expect(text).toMatch(/does not exist/)
      expect(paths).toEqual([])
    })

    it('runs with a wpPath inside the root, passing the resolved path', async () => {
      const site = join(root, 'site')
      await mkdir(site)
      const themeDir = await themeIn(root, { local: { type: 'local', wpCli: 'wp', wpPath: site } })
      const { res, paths } = await plan(themeDir)
      expect(res.isError).toBeFalsy()
      expect(paths).toHaveLength(1)
      expect(paths[0]).toMatch(/[\\/]site$/)
    })

    it('runs with a wpPath listed in STRATAWP_MCP_ALLOWED_WP_PATHS', async () => {
      process.env['STRATAWP_MCP_ALLOWED_WP_PATHS'] = ` /nowhere , ${outside}`
      const site = join(outside, 'app/public')
      await mkdir(site, { recursive: true })
      const themeDir = await themeIn(root, { local: { type: 'local', wpCli: 'wp', wpPath: site } })
      const { res, paths } = await plan(themeDir)
      expect(res.isError).toBeFalsy()
      expect(paths).toHaveLength(1)
    })
  })

  describe('theme folder validation', () => {
    async function expectRefused(makeDir: () => Promise<string>) {
      const themeDir = await makeDir()
      let called = 0
      const { client } = await connect(undefined, {
        readSite: async () => {
          called++
          return snapshot
        },
      })
      const res = await client.callTool({
        name: 'bake_plan',
        arguments: { themeDir, environment: 'local' },
      })
      expect(res.isError).toBe(true)
      expect(called).toBe(0)
    }

    it('refuses a relative path', () => expectRefused(async () => 'demo'))
    it('refuses an empty path', () => expectRefused(async () => ''))
    it('refuses a missing directory', async () =>
      expectRefused(async () => join(await tempDir(), 'missing')))
    it('refuses a directory without a Theme Name style.css', async () =>
      expectRefused(async () => {
        const dir = await themeWith({ local: { type: 'local', wpCli: 'wp' } })
        await writeFile(join(dir, 'style.css'), 'body {}')
        return dir
      }))
    it('refuses a monorepo root', async () =>
      expectRefused(async () => {
        const dir = await themeWith({ local: { type: 'local', wpCli: 'wp' } })
        await writeFile(join(dir, 'pnpm-workspace.yaml'), "packages:\n  - 'packages/*'\n")
        return dir
      }))
  })
})
