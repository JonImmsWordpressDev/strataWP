import { describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'child_process'
import { BakeError } from '../errors'
import { buildReaderCode, parseReaderOutput, readSite, READER_VERSION } from '../reader'
import { END_MARKER, START_MARKER } from '../reader-script'
import type { BakeEnvironment } from '../environment'
import type { EnvironmentConfig } from '../../utils/deploy-config'

const sshStub = vi.hoisted(() => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  executeCommand: vi.fn(),
}))
vi.mock('../../deployers/ssh', () => ({
  SSHDeployer: class {
    connect = sshStub.connect
    disconnect = sshStub.disconnect
    executeCommand = sshStub.executeCommand
  },
}))

const snapshot = {
  readerVersion: 2,
  styleVariation: null,
  fonts: [],
  site: { homeUrl: 'https://example.com', wpVersion: '6.7.1', activeStylesheet: 'example-theme' },
  theme: 'example-theme',
  templates: [
    {
      type: 'wp_template',
      slug: 'home',
      title: 'Home',
      content: '<!-- wp:paragraph --><p>Hi</p><!-- /wp:paragraph -->',
      modifiedGmt: '2026-01-02T03:04:05Z',
      area: null,
      origin: 'theme',
      plugin: null,
    },
  ],
  globalStyles: null,
  navigation: [],
  syncedPatterns: [],
  otherThemes: [],
}

const wrap = (data: unknown) => `<<<STRATAWP-BAKE>>>${JSON.stringify(data)}<<<END-STRATAWP-BAKE>>>`

describe('buildReaderCode', () => {
  it('embeds the slug as a string literal', () => {
    const code = buildReaderCode('jonimms-theme')
    expect(code).toContain('"jonimms-theme"')
  })

  it('rejects a slug that could inject code', () => {
    expect(() => buildReaderCode("x'; system('id'); '")).toThrow(BakeError)
    expect(() => buildReaderCode('')).toThrow(BakeError)
    expect(() => buildReaderCode('a b')).toThrow(BakeError)
  })

  it('uses no write functions', () => {
    const code = buildReaderCode('example-theme')
    expect(code).not.toMatch(
      /wp_insert_post|wp_update_post|update_option|add_option|delete_option|wp_delete_post|update_post_meta|set_theme_mod/
    )
  })
})

describe('reader script constants', () => {
  it('builds the PHP from the shared markers and version', () => {
    const code = buildReaderCode('example-theme')
    // The markers are built from two string parts: the literal never reaches the command line.
    const joined = (marker: string) => {
      const mid = Math.floor(marker.length / 2)
      return `'${marker.slice(0, mid)}' . '${marker.slice(mid)}'`
    }
    expect(code).toContain(`echo ${joined(START_MARKER)} . wp_json_encode(`)
    expect(code).toContain(`) . ${joined(END_MARKER)};`)
    expect(code).not.toContain(START_MARKER)
    expect(code).not.toContain(END_MARKER)
    expect(code).toContain(`'readerVersion'    => ${READER_VERSION}`)
    expect(code).not.toContain('__')
    expect(code).toContain('JSON_HEX_TAG')
  })

  it('reads Font Library families and faces and the variation title', () => {
    const code = buildReaderCode('example-theme')
    expect(code).toContain('wp_font_family')
    expect(code).toContain('wp_font_face')
    expect(code).toContain('wp_get_font_dir')
    expect(code).toContain("'fonts'")
    expect(code).toContain("'styleVariation'")
  })

  it('treats the default record title, in English or translated, as no variation', () => {
    const code = buildReaderCode('example-theme')
    for (const title of ['Custom Styles', 'Default']) {
      expect(code).toContain(`'${title}'`)
      expect(code).toContain(`translate( '${title}', 'default' )`)
    }
    expect(code).toMatch(/! in_array\( \$styles_title, \$plain_titles, true \)/)
    expect(code).toMatch(/! in_array\( \$inner_title, \$plain_titles, true \)/)
  })

  it('picks Global Styles newest first like core', () => {
    expect(buildReaderCode('example-theme')).toMatch(/'date' => 'DESC'/)
  })

  it("keeps only the theme's own templates, parts and styles, by their wp_theme term names", () => {
    const code = buildReaderCode('example-theme')
    // A tax_query is not relied on: posts are filtered by their terms in PHP.
    expect(code).not.toContain("'tax_query'")
    expect(code).toContain(
      `$names = wp_get_post_terms( $post->ID, 'wp_theme', array( 'fields' => 'names' ) );`
    )
    expect(code).toContain(
      `return ! is_wp_error( $names ) && is_array( $names ) && in_array( $theme, $names, true );`
    )
    expect(code).toContain('$has_theme( $post, $theme )')
    // Templates and parts come from $themed, and so does the styles record, newest of this
    // theme's records first, after the filter.
    expect(code).toContain('foreach ( $themed( $type, $stratawp_theme ) as $post ) {')
    expect(code).toContain('$styles_posts  = array_slice(')
    expect(code).not.toContain(`'numberposts' => 1`)
  })
})

describe('parseReaderOutput', () => {
  it('reads between the markers and ignores noise before them', () => {
    const out = `PHP Warning: foo\n${wrap(snapshot)}\n`
    expect(parseReaderOutput(out, 'production').theme).toBe('example-theme')
  })

  it('names the environment when markers are missing', () => {
    expect(() => parseReaderOutput('nothing here', 'production')).toThrow(
      /production.*no bake data/
    )
  })

  it('rejects version 1 and names it', () => {
    expect(() => parseReaderOutput(wrap({ ...snapshot, readerVersion: 1 }), 'production')).toThrow(
      /reader version 1/
    )
  })

  it('rejects an unknown reader version', () => {
    expect(() => parseReaderOutput(wrap({ ...snapshot, readerVersion: 3 }), 'production')).toThrow(
      /reader version/
    )
  })

  it('accepts a version 2 payload with fonts and a style variation', () => {
    const fonts = [
      {
        slug: 'example-sans',
        name: 'Example Sans',
        fontFamily: '"Example Sans", sans-serif',
        faces: [
          {
            fontWeight: '400',
            fontStyle: 'normal',
            src: 'https://example.com/wp-content/fonts/example-sans.woff2',
            file: 'example-sans.woff2',
          },
        ],
      },
    ]
    const out = parseReaderOutput(
      wrap({ ...snapshot, fonts, styleVariation: 'Midnight' }),
      'production'
    )
    expect(out.fonts).toEqual(fonts)
    expect(out.styleVariation).toBe('Midnight')
  })

  it('reads unsynced patterns, and accepts a payload without them', () => {
    const unsyncedPatterns = [{ id: 12, slug: 'pricing', title: 'Pricing' }]
    const out = parseReaderOutput(wrap({ ...snapshot, unsyncedPatterns }), 'production')
    expect(out.unsyncedPatterns).toEqual(unsyncedPatterns)
    expect(parseReaderOutput(wrap(snapshot), 'production').unsyncedPatterns).toBeUndefined()
    expect(() =>
      parseReaderOutput(wrap({ ...snapshot, unsyncedPatterns: 'x' }), 'production')
    ).toThrow(/unexpected shape/)
  })

  it('collects unsynced patterns instead of dropping them', () => {
    const code = buildReaderCode('example-theme')
    expect(code).toMatch(
      /'unsynced' === get_post_meta\( \$post->ID, 'wp_pattern_sync_status', true \) \) \{\s*\$unsynced\[\] = array\(/
    )
    expect(code).toContain(`'unsyncedPatterns' => $unsynced,`)
  })

  it('rejects a payload without a fonts array', () => {
    const { fonts: _fonts, ...rest } = snapshot
    expect(() => parseReaderOutput(wrap(rest), 'production')).toThrow(/unexpected shape/)
  })

  it('rejects malformed JSON', () => {
    expect(() =>
      parseReaderOutput('<<<STRATAWP-BAKE>>>{nope<<<END-STRATAWP-BAKE>>>', 'production')
    ).toThrow(/production/)
  })
})

describe('readSite', () => {
  it('runs local environments as argv without a shell', async () => {
    const exec = vi.fn().mockResolvedValue(wrap(snapshot))
    const env: BakeEnvironment = {
      name: 'local',
      kind: 'local',
      wpCli: ['/usr/bin/wp', '--skip-plugins'],
      wpPath: '/srv/wp',
    }
    const result = await readSite(env, 'example-theme', { exec })
    expect(result.templates).toHaveLength(1)
    const [cmd, args] = exec.mock.calls[0]
    expect(cmd).toBe('/usr/bin/wp')
    expect(args[0]).toBe('--skip-plugins')
    expect(args[1]).toBe('eval')
    expect(args[2]).toBe(buildReaderCode('example-theme'))
    expect(args[3]).toBe('--path=/srv/wp')
  })

  it('omits --path when none is set', async () => {
    const exec = vi.fn().mockResolvedValue(wrap(snapshot))
    await readSite({ name: 'l', kind: 'local', wpCli: ['wp'] }, 'example-theme', { exec })
    expect(exec.mock.calls[0][1]).toEqual(['eval', buildReaderCode('example-theme')])
  })

  it('runs ssh environments through runRemote with a single-quoted command', async () => {
    const runRemote = vi.fn().mockResolvedValue(wrap(snapshot))
    const config = { type: 'ssh', host: 'example.com' } as unknown as EnvironmentConfig
    const env: BakeEnvironment = { name: 'production', kind: 'ssh', config, wpPath: '/var/www' }
    await readSite(env, 'example-theme', { runRemote })
    const [passedConfig, command] = runRemote.mock.calls[0]
    expect(passedConfig).toBe(config)
    expect(command.startsWith("wp eval '")).toBe(true)
    expect(command.endsWith(" --path='/var/www'")).toBe(true)
  })

  it('round-trips the remote command through a shell unchanged', async () => {
    const runRemote = vi.fn().mockResolvedValue(wrap(snapshot))
    const config = { type: 'ssh', host: 'example.com' } as unknown as EnvironmentConfig
    const wpPath = "/var/it's here/wp"
    await readSite({ name: 'p', kind: 'ssh', config, wpPath }, 'example-theme', { runRemote })
    const command: string = runRemote.mock.calls[0][1]
    const code = buildReaderCode('example-theme')
    expect(code).toContain("'")
    expect(code).toContain('\\')
    expect(code).toContain('\n')
    const out = execFileSync('sh', ['-c', `wp() { printf '%s\\0' "$@"; }; ${command}`], {
      encoding: 'utf8',
    })
    expect(out.split('\0').slice(0, -1)).toEqual(['eval', code, `--path=${wpPath}`])
  })

  it('disconnects the default remote runner when the command throws', async () => {
    sshStub.connect.mockResolvedValue(undefined)
    sshStub.disconnect.mockResolvedValue(undefined)
    sshStub.executeCommand.mockRejectedValue(new Error('boom'))
    const config = { type: 'ssh', host: 'example.com' } as unknown as EnvironmentConfig
    await expect(
      readSite({ name: 'production', kind: 'ssh', config }, 'example-theme')
    ).rejects.toThrow(/production.*boom/)
    expect(sshStub.disconnect).toHaveBeenCalledTimes(1)
  })

  it('closes the connection and names the environment when the remote command hangs', async () => {
    sshStub.connect.mockResolvedValue(undefined)
    sshStub.disconnect.mockClear()
    sshStub.disconnect.mockResolvedValue(undefined)
    sshStub.executeCommand.mockReturnValue(new Promise(() => {}))
    const config = { type: 'ssh', host: 'example.com' } as unknown as EnvironmentConfig
    const err = await readSite({ name: 'production', kind: 'ssh', config }, 'example-theme', {
      timeoutMs: 20,
    }).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(/production.*timed out/)
    expect(sshStub.disconnect).toHaveBeenCalledTimes(1)
  })

  it('does not rewrite placeholders inside the slug', () => {
    for (const slug of ['__END__', '__START__', '__VERSION__']) {
      expect(buildReaderCode(slug)).toContain(`$stratawp_theme = "${slug}";`)
    }
  })

  it('reports stderr, not the command line, when a local run fails', async () => {
    const exec = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('Command failed: wp eval <?php'), { stderr: 'Error: no WordPress' })
      )
    const err = await readSite({ name: 'local', kind: 'local', wpCli: ['wp'] }, 'example-theme', {
      exec,
    }).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(/local.*no WordPress/)
    expect(err.message).not.toMatch(/Command failed/)
  })

  it('reports a timeout by environment name, with the real number of seconds', async () => {
    const exec = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { timedOut: true }))
    await expect(
      readSite({ name: 'local', kind: 'local', wpCli: ['wp'] }, 'example-theme', { exec })
    ).rejects.toThrow(/local.*timed out after 120 s/)
    await expect(
      readSite({ name: 'local', kind: 'local', wpCli: ['wp'] }, 'example-theme', {
        exec,
        timeoutMs: 5000,
      })
    ).rejects.toThrow(/timed out after 5 s/)
  })

  it('passes timeoutMs to the local exec', async () => {
    const exec = vi.fn().mockResolvedValue(wrap(snapshot))
    await readSite({ name: 'l', kind: 'local', wpCli: ['wp'] }, 'example-theme', {
      exec,
      timeoutMs: 7000,
    })
    expect(exec.mock.calls[0][2]).toBe(7000)
  })

  it('names the command and environment when the local WP-CLI binary is missing', async () => {
    const exec = vi.fn().mockRejectedValue(Object.assign(new Error('spawn'), { code: 'ENOENT' }))
    const err = await readSite(
      { name: 'local', kind: 'local', wpCli: ['/nope/wp'] },
      'example-theme',
      { exec }
    ).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toBe('WP-CLI command "/nope/wp" was not found for environment "local"')
  })

  it('rejects a snapshot with the wrong shape', async () => {
    const exec = vi.fn().mockResolvedValue(wrap({ ...snapshot, templates: 'nope' }))
    await expect(
      readSite({ name: 'local', kind: 'local', wpCli: ['wp'] }, 'example-theme', { exec })
    ).rejects.toThrow(/local.*unexpected shape/)
  })

  it('names the environment when remote output has no markers', async () => {
    const runRemote = vi.fn().mockResolvedValue('Error: nope')
    const config = { type: 'ssh', host: 'example.com' } as unknown as EnvironmentConfig
    await expect(
      readSite({ name: 'production', kind: 'ssh', config }, 'example-theme', { runRemote })
    ).rejects.toThrow(/production.*no bake data/)
  })

  it('exposes the reader version', () => {
    expect(READER_VERSION).toBe(2)
  })
})
