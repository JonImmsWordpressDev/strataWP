import { describe, expect, it } from 'vitest'
import { BakeError } from '../errors'
import {
  buildClearCode,
  CLEAR_END_MARKER,
  CLEAR_START_MARKER,
  STYLES_RESET_CONTENT,
} from '../clear-script'
import type { ClearCandidate } from '../clear-script'

const single: ClearCandidate = {
  key: 'template:single',
  type: 'wp_template',
  slug: 'single',
  modifiedGmt: '2026-08-09T12:00:00Z',
  contentHash: 'a'.repeat(64),
  title: 'Single',
}
const header: ClearCandidate = {
  key: 'part:header',
  type: 'wp_template_part',
  slug: 'header',
  modifiedGmt: '2026-08-09T12:00:00Z',
  contentHash: 'b'.repeat(64),
  title: 'Header',
}
const styles: ClearCandidate = {
  key: 'styles',
  type: 'wp_global_styles',
  slug: null,
  modifiedGmt: '2026-08-09T12:00:00Z',
  contentHash: 'c'.repeat(64),
  title: 'Global Styles',
}

const joined = (marker: string) => {
  const mid = Math.floor(marker.length / 2)
  return `'${marker.slice(0, mid)}' . '${marker.slice(mid)}'`
}

/** Every `name(` call in the PHP, language constructs included; strings and comments left out. */
function calls(code: string): string[] {
  const bare = code.replace(/^\s*\/\/[^\n]*/gm, '').replace(/'(?:\\.|[^'\\])*'/g, "''")
  const names = new Set<string>()
  for (const m of bare.matchAll(/(?<![$>\w])([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) names.add(m[1])
  return [...names].sort()
}

describe('buildClearCode', () => {
  it('embeds the theme and candidates as one JSON literal, without titles', () => {
    const code = buildClearCode('example-theme', [single, header, styles])
    const payload = JSON.stringify({
      theme: 'example-theme',
      candidates: [
        {
          key: 'template:single',
          type: 'wp_template',
          slug: 'single',
          modifiedGmt: '2026-08-09T12:00:00Z',
          contentHash: 'a'.repeat(64),
        },
        {
          key: 'part:header',
          type: 'wp_template_part',
          slug: 'header',
          modifiedGmt: '2026-08-09T12:00:00Z',
          contentHash: 'b'.repeat(64),
        },
        {
          key: 'styles',
          type: 'wp_global_styles',
          slug: null,
          modifiedGmt: '2026-08-09T12:00:00Z',
          contentHash: 'c'.repeat(64),
        },
      ],
    })
    expect(code).toContain(`$stratawp_input = json_decode( '${payload}', true );`)
    expect(code.match(/json_decode\(/g)).toHaveLength(1)
    expect(code).not.toContain('"Single"')
    expect(code).not.toContain('Global Styles"')
  })

  it('writes only through wp_trash_post and wp_update_post', () => {
    const code = buildClearCode('example-theme', [single, styles])
    expect(code).toContain('wp_trash_post( $stratawp_id )')
    expect(code).toContain('wp_update_post(')
    expect(code).not.toMatch(
      /wp_delete_post|wp_insert_post|update_option|add_option|delete_option|update_post_meta|delete_post_meta|wp_set_object_terms|wp_set_post_terms|set_theme_mod|\$wpdb/
    )
    // The whole set of calls the script makes: anything new must be added here on purpose.
    expect(calls(code)).toEqual(
      [
        'array',
        // Read-only, for the synced pattern checks (#183): the posts that still use it.
        'array_diff',
        'array_keys',
        'array_values',
        'get_post_meta',
        'get_post_stati',
        'get_post_types',
        'implode',
        'is_numeric',
        'ksort',
        'parse_blocks',
        'use',
        // After a synced pattern is trashed: the theme's pattern file cache is dropped.
        'wp_get_theme',
        'method_exists',
        'count',
        'defined',
        'empty',
        'foreach',
        'function',
        'function_exists',
        'get_posts',
        'gmdate',
        'hash',
        'if',
        'in_array',
        'is_array',
        'is_string',
        'is_wp_error',
        'isset',
        'json_decode',
        'preg_match',
        'str_starts_with',
        'strtotime',
        'wp_clean_theme_json_cache',
        'wp_get_post_terms',
        'wp_json_encode',
        'wp_slash',
        'wp_trash_post',
        'wp_update_post',
      ].sort()
    )
  })

  it('resets Global Styles to what "Reset styles" saves, and cleans the cache only if it can', () => {
    expect(STYLES_RESET_CONTENT).toBe('{"version":3,"isGlobalStylesUserThemeJSON":true}')
    expect(JSON.stringify({ version: 3, isGlobalStylesUserThemeJSON: true })).toBe(
      STYLES_RESET_CONTENT
    )
    const code = buildClearCode('example-theme', [styles])
    expect(code).toContain(
      `$stratawp_reset = wp_json_encode( array( 'version' => 3, 'isGlobalStylesUserThemeJSON' => true ) );`
    )
    expect(code).toContain(
      `wp_update_post( wp_slash( array( 'ID' => $stratawp_id, 'post_content' => $stratawp_reset ) ), true )`
    )
    expect(code).toContain(
      `if ( $stratawp_any_reset && function_exists( 'wp_clean_theme_json_cache' ) ) {\n\twp_clean_theme_json_cache();\n}`
    )
  })

  it('checks the post against the theme, its type and the modified time before writing', () => {
    const code = buildClearCode('example-theme', [single, styles])
    // Published posts of the type (and slug), then the theme's own by their term names.
    expect(code).toContain(`'post_status'      => 'publish'`)
    expect(code).toContain(`$stratawp_args['name'] = $stratawp_slug;`)
    expect(code).toContain(`'date' => 'DESC'`)
    expect(code).not.toContain("'tax_query'")
    expect(code).not.toContain(`'numberposts' => 1`)
    expect(code).not.toContain(`'numberposts' => 2`)
    expect(code).toContain(`'numberposts'      => -1`)
    expect(code).toContain(
      `$stratawp_found_names = wp_get_post_terms( $stratawp_found->ID, 'wp_theme', array( 'fields' => 'names' ) );`
    )
    expect(code).toContain(`in_array( $stratawp_theme, $stratawp_found_names, true )`)
    // Only this theme's posts count: zero is "not found", more than one a refused duplicate,
    // and the styles pick is the newest of this theme's records.
    const filter = code.indexOf('$stratawp_found_names = wp_get_post_terms(')
    expect(filter).toBeGreaterThan(code.indexOf('get_posts( $stratawp_args )'))
    expect(code.indexOf(`'not found'`)).toBeGreaterThan(filter)
    expect(code).toContain('if ( empty( $stratawp_mine ) ) {')
    expect(code).toContain('if ( ! $stratawp_styles && count( $stratawp_mine ) > 1 ) {')
    expect(code).toContain('$stratawp_post = $stratawp_mine[0];')
    // The checks, each with its reason, all before the first write call.
    const firstWrite = Math.min(code.indexOf('wp_trash_post('), code.indexOf('wp_update_post('))
    for (const check of [
      `'not found'`,
      `'more than one post has this slug'`,
      `'wrong type'`,
      `'not published'`,
      `'other theme'`,
      `'edited on the site since the check'`,
      `$stratawp_iso( $stratawp_post->post_modified_gmt ) !== $stratawp_modified`,
      `in_array( $stratawp_theme, $stratawp_names, true )`,
      `$stratawp_type !== $stratawp_post->post_type`,
      `hash( 'sha256', $stratawp_post->post_content ) !== $stratawp_hash`,
    ]) {
      expect(code.indexOf(check), check).toBeGreaterThan(-1)
      expect(code.indexOf(check), check).toBeLessThan(firstWrite)
    }
  })

  it('validates each decoded candidate in PHP as well', () => {
    const code = buildClearCode('example-theme', [single])
    // \z, not $: a trailing newline must not match.
    expect(code).toContain(`'/^[A-Za-z0-9][A-Za-z0-9_-]*\\z/'`)
    expect(code).not.toContain(`_-]*$/'`)
    expect(code).toContain(`'/^[0-9a-f]{64}\\z/'`)
    expect(code).toContain(`'invalid candidate'`)
    expect(code).toContain(`$stratawp_out['error'] = 'invalid input';`)
  })

  it('never trashes when the trash is turned off, since wp_trash_post would delete', () => {
    const code = buildClearCode('example-theme', [single])
    expect(code).toContain(`defined( 'EMPTY_TRASH_DAYS' ) && ! EMPTY_TRASH_DAYS`)
    expect(code.indexOf('EMPTY_TRASH_DAYS')).toBeLessThan(code.indexOf('wp_trash_post('))
  })

  it('prints its result between its own markers, built from two parts', () => {
    const code = buildClearCode('example-theme', [single])
    expect(code).toContain(
      `echo ${joined(CLEAR_START_MARKER)} . wp_json_encode( $stratawp_out ) . ${joined(CLEAR_END_MARKER)};`
    )
    expect(code).not.toContain(CLEAR_START_MARKER)
    expect(code).not.toContain(CLEAR_END_MARKER)
  })

  it('refuses a theme slug or a candidate that could inject code or reach another post', () => {
    expect(() => buildClearCode("x'; system('id'); '", [single])).toThrow(BakeError)
    expect(() => buildClearCode('', [single])).toThrow(BakeError)
    const bad: Array<Partial<ClearCandidate>> = [
      { slug: '../functions', key: 'template:../functions' },
      { slug: "x'", key: "template:x'" },
      { slug: '', key: 'template:' },
      { key: 'template:archive' }, // key and slug disagree
      { key: 'part:single' }, // key and type disagree
      { modifiedGmt: "2026'" },
      { modifiedGmt: '2026-08-09 12:00:00' },
      { type: 'wp_navigation' as ClearCandidate['type'] },
      { slug: null, key: 'template:null' }, // String(null) would pass the slug rule
      { contentHash: '' },
      { contentHash: 'A'.repeat(64) },
      { contentHash: "a'".repeat(32) },
    ]
    for (const change of bad) {
      expect(() => buildClearCode('example-theme', [{ ...single, ...change }])).toThrow(BakeError)
    }
    expect(() => buildClearCode('example-theme', [{ ...styles, slug: 'x' }])).toThrow(BakeError)
    expect(() => buildClearCode('example-theme', [{ ...styles, key: 'styles:x' }])).toThrow(
      BakeError
    )
    expect(() => buildClearCode('example-theme', [single, { ...single }])).toThrow(BakeError)
  })

  it('clears a synced pattern by slug, last, only while nothing uses it', () => {
    const pattern: ClearCandidate = {
      key: 'pattern:call-to-action',
      type: 'wp_block',
      slug: 'call-to-action',
      modifiedGmt: '2026-12-01T09:00:00Z',
      contentHash: 'd'.repeat(64),
      title: 'Call to action',
    }
    const code = buildClearCode('example-theme', [pattern, single])
    expect(code).toContain(
      '"key":"pattern:call-to-action","type":"wp_block","slug":"call-to-action"'
    )
    // PHP maps the type to its key prefix and orders patterns after everything else.
    expect(code).toContain("'wp_block'         => 'pattern:',")
    expect(code).toContain('foreach ( array( false, true ) as $stratawp_blocks_now )')
    // A synced pattern has no theme term; it must still be synced and used by nothing.
    expect(code).toContain('if ( $stratawp_block ) {\n\t\t\t$stratawp_mine[] = $stratawp_found;')
    expect(code).toContain(
      "'unsynced' === get_post_meta( $stratawp_id, 'wp_pattern_sync_status', true )"
    )
    expect(code).toContain("'reason' => 'still used by post ' . implode( ', ', $stratawp_used )")
    // A pattern key must match its slug, and the slug must be plain.
    expect(() =>
      buildClearCode('example-theme', [{ ...pattern, key: 'template:call-to-action' }])
    ).toThrow(BakeError)
    expect(() => buildClearCode('example-theme', [{ ...pattern, slug: '../x' }])).toThrow(BakeError)
  })

  it('accepts an empty modified time (a zero date reads as empty)', () => {
    expect(() => buildClearCode('example-theme', [{ ...single, modifiedGmt: '' }])).not.toThrow()
  })
})
