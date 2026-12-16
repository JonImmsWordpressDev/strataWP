import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CORE_BLOCKS, PHP_TOKEN, parseBlockMarkup, supportAttributes, typeProblem } from '../blocks'
import { formatReport } from '../format'
import { PHP_MASK, maskPhp } from '../php'
import { reviewTheme } from '../review'
import { RULES } from '../rules'
import { THEME_015 } from '../rules/blocks'
import { cleanupThemes, goodBlockFiles, makeTheme, type Files } from './helpers'
import { runRule } from './rule-helpers'

afterEach(cleanupThemes)

const packageDir = join(__dirname, '..', '..')

const pattern = (body: string): string =>
  `<?php\n/**\n * Title: X\n * Slug: fixture-theme/x\n */\n?>\n${body}\n`

const theme = (extra: Files): Files => ({ ...goodBlockFiles(), ...extra })

const HERO_BLOCK = JSON.stringify({
  apiVersion: 3,
  name: 'fixture-theme/hero',
  attributes: {
    heading: { type: 'string' },
    layoutStyle: { type: 'string', enum: ['split', 'centered'] },
    count: { type: 'integer' },
  },
  supports: { align: ['wide', 'full'], color: { gradients: true } },
})

describe('THEME-015 good fixtures', () => {
  it('accepts valid core markup, supports-derived and global attributes', () => {
    const results = runRule(
      THEME_015,
      theme({
        'templates/index.html': [
          '<!-- wp:template-part {"slug":"header","tagName":"header","area":"header"} /-->',
          '<!-- wp:group {"tagName":"main","align":"full","layout":{"type":"constrained"},"backgroundColor":"base","textColor":"contrast","className":"site-main","anchor":"main","metadata":{"name":"Main"},"lock":{"move":true},"style":{"spacing":{"padding":{"top":"1rem"}}}} -->',
          '<div id="main" class="wp-block-group site-main"><!-- wp:heading {"level":1,"fontSize":"large","fontFamily":"body"} -->',
          '<h1 class="wp-block-heading">Hi</h1>',
          '<!-- /wp:heading --></div>',
          '<!-- /wp:group -->',
          '<!-- wp:post-content /-->',
        ].join('\n'),
        'parts/footer.html':
          '<!-- wp:paragraph {"dropCap":false,"placeholder":"x"} -->\n<p>x</p>\n<!-- /wp:paragraph -->\n',
      })
    )
    expect(results).toEqual([])
  })

  it('accepts attributes in an older block version format, which WordPress migrates', () => {
    const results = runRule(
      THEME_015,
      theme({
        'parts/x.html': [
          '<!-- wp:heading {"textAlign":"center"} --><h2 class="has-text-align-center">x</h2><!-- /wp:heading -->',
          '<!-- wp:image {"id":1,"width":600,"height":400} --><figure></figure><!-- /wp:image -->',
          '<!-- wp:button {"width":50} --><div></div><!-- /wp:button -->',
        ].join('\n'),
      })
    )
    expect(results).toEqual([])
  })

  it('checks the theme’s own blocks from block.json and their supports', () => {
    const results = runRule(
      THEME_015,
      theme({
        'src/blocks/hero/block.json': HERO_BLOCK,
        'patterns/x.php': pattern(
          '<!-- wp:fixture-theme/hero {"heading":"Hi","layoutStyle":"split","count":3,"align":"wide","gradient":"sunset"} /-->'
        ),
      })
    )
    expect(results).toEqual([])
  })

  it('skips values PHP prints, inside and outside JSON strings', () => {
    const results = runRule(
      THEME_015,
      theme({
        'patterns/x.php': pattern(
          [
            '<!-- wp:image {"id":<?php echo (int) $id; ?>,"sizeSlug":"large"} -->',
            '<figure class="wp-block-image"><img src="<?php echo esc_url( $src ); ?>" alt=""/></figure>',
            '<!-- /wp:image -->',
            '<!-- wp:cover {"url":"<?php echo esc_url( get_theme_file_uri( "a.jpg" ) ); ?>","dimRatio":50} -->',
            '<div class="wp-block-cover"></div>',
            '<!-- /wp:cover -->',
            '<?php echo \'<!-- wp:not-a-block {"x":1} /-->\'; ?>',
          ].join('\n')
        ),
      })
    )
    expect(results).toEqual([])
  })

  it('accepts names registered with register_block_type() in PHP without checking attributes', () => {
    const results = runRule(
      THEME_015,
      theme({
        'inc/blocks.php':
          "<?php\nregister_block_type( 'fixture-theme/legacy', array( 'render_callback' => 'x' ) );\n",
        'parts/x.html': '<!-- wp:fixture-theme/legacy {"anything":1} /-->\n',
      })
    )
    expect(results).toEqual([])
  })

  it('does not apply to classic themes', () => {
    expect(THEME_015.appliesTo).toEqual(['block', 'hybrid'])
  })
})

describe('THEME-015 bad fixtures', () => {
  it('flags a misspelled core block with a suggestion, file and line', () => {
    const results = runRule(
      THEME_015,
      theme({
        'templates/index.html':
          '<!-- wp:post-content /-->\n<!-- wp:paragrah -->\n<p>x</p>\n<!-- /wp:paragrah -->\n',
      })
    )
    expect(results).toEqual([
      {
        message: `Unknown block "core/paragrah": not a core block in @wordpress/block-library ${CORE_BLOCKS.version} (did you mean "core/paragraph"?)`,
        file: 'templates/index.html',
        line: 2,
        severity: 'error',
      },
    ])
  })

  it('suggests the theme namespace when a theme block is written without one', () => {
    const [result] = runRule(
      THEME_015,
      theme({ 'src/blocks/hero/block.json': HERO_BLOCK, 'parts/x.html': '<!-- wp:hero /-->' })
    )
    expect(result?.message).toContain('(did you mean "fixture-theme/hero"?)')
  })

  it('flags an unknown block in the theme namespace', () => {
    const results = runRule(
      THEME_015,
      theme({
        'src/blocks/hero/block.json': HERO_BLOCK,
        'parts/x.html': '<!-- wp:fixture-theme/heroo /-->',
      })
    )
    expect(results).toEqual([
      expect.objectContaining({
        message:
          'Unknown block "fixture-theme/heroo": not defined by this theme (did you mean "fixture-theme/hero"?)',
        severity: 'error',
      }),
    ])
  })

  it('flags an unknown attribute as a warning, on the line of the attribute', () => {
    const results = runRule(
      THEME_015,
      theme({
        'parts/x.html':
          '<!-- wp:group {\n  "tagName":"div",\n  "tagname":"main"\n} -->\n<div></div>\n<!-- /wp:group -->',
      })
    )
    expect(results).toEqual([
      {
        message:
          'core/group: unknown attribute "tagname" (did you mean "tagName"?); WordPress drops it when the block is parsed',
        file: 'parts/x.html',
        line: 3,
        severity: 'warning',
      },
    ])
  })

  it('flags supports-derived attributes the block does not support', () => {
    // core/spacer has no color or typography support.
    const results = runRule(
      THEME_015,
      theme({
        'parts/x.html':
          '<!-- wp:spacer {"height":"2rem","fontSize":"large"} --><div></div><!-- /wp:spacer -->',
      })
    )
    expect(results.map((r) => r.message)).toEqual([
      'core/spacer: unknown attribute "fontSize"; WordPress drops it when the block is parsed',
    ])
  })

  it('flags wrong types and values outside an enum as errors', () => {
    const results = runRule(
      THEME_015,
      theme({
        'src/blocks/hero/block.json': HERO_BLOCK,
        'parts/x.html': [
          '<!-- wp:heading {"level":"2"} --><h2>x</h2><!-- /wp:heading -->',
          '<!-- wp:fixture-theme/hero {"layoutStyle":"grid","count":1.5,"align":"middle"} /-->',
        ].join('\n'),
      })
    )
    expect(results.map((r) => [r.severity, r.line, r.message])).toEqual([
      [
        'error',
        1,
        'core/heading: attribute "level" should be number, not string; WordPress discards the value',
      ],
      [
        'error',
        2,
        'fixture-theme/hero: attribute "layoutStyle" should be one of "split", "centered", not "grid"; WordPress discards the value',
      ],
      [
        'error',
        2,
        'fixture-theme/hero: attribute "count" should be integer, not number; WordPress discards the value',
      ],
      [
        'error',
        2,
        'fixture-theme/hero: attribute "align" should be one of "left", "center", "right", "wide", "full", "", not "middle"; WordPress discards the value',
      ],
    ])
  })

  it('flags attributes that are not valid JSON', () => {
    const [result] = runRule(
      THEME_015,
      theme({
        'parts/x.html': '<!-- wp:group {"tagName":"div",} -->\n<div></div>\n<!-- /wp:group -->',
      })
    )
    expect(result).toMatchObject({ file: 'parts/x.html', line: 1, severity: 'error' })
    expect(result?.message).toMatch(
      /^core\/group: attributes are not valid JSON \(.+\); WordPress parses the block with no attributes$/
    )
  })

  it('flags comments WordPress does not read as block delimiters', () => {
    const results = runRule(
      THEME_015,
      theme({ 'parts/x.html': '<!-- wp:Paragraph -->\n<p>x</p>\n<!-- /wp:paragraph-->' })
    )
    expect(results.map((r) => [r.line, r.severity, r.message])).toEqual([
      [
        1,
        'error',
        '"<!-- wp:Paragraph -->" is not a valid block comment, so WordPress keeps it as HTML (block names are lowercase, and "-->" needs a space before it)',
      ],
      [
        3,
        'error',
        '"<!-- /wp:paragraph-->" is not a valid block comment, so WordPress keeps it as HTML (block names are lowercase, and "-->" needs a space before it)',
      ],
    ])
  })

  it('reports a sourced attribute in the comment as info, once per file', () => {
    const button =
      '<!-- wp:button {"url":"#"} --><div class="wp-block-button"><a href="#">x</a></div><!-- /wp:button -->'
    const results = runRule(THEME_015, theme({ 'parts/x.html': `${button}\n${button}` }))
    expect(results).toEqual([
      {
        message:
          'core/button: attribute "url" is read from the block\'s HTML (source "attribute"), so its value in the comment is ignored',
        file: 'parts/x.html',
        line: 1,
        severity: 'info',
      },
    ])
  })

  it('reports third-party blocks as info, once per block per file, and does not check them', () => {
    const results = runRule(
      THEME_015,
      theme({
        'templates/index.html':
          '<!-- wp:woocommerce/cart {"anything":true} /-->\n<!-- wp:woocommerce/cart /-->\n<!-- wp:post-content /-->',
      })
    )
    expect(results).toEqual([
      {
        message:
          'woocommerce/cart is not a core or theme block, so it is not checked; it needs the plugin that registers it',
        file: 'templates/index.html',
        line: 1,
        severity: 'info',
      },
    ])
  })
})

describe('parseBlockMarkup', () => {
  it('returns openers and void blocks, not closers, with core/ added', () => {
    const { blocks, malformed } = parseBlockMarkup(
      '<!-- wp:group {"a":1} -->\n<!-- wp:my/x /-->\n<!-- /wp:group -->',
      false
    )
    expect(blocks.map((b) => [b.name, b.attributes])).toEqual([
      ['core/group', { a: 1 }],
      ['my/x', undefined],
    ])
    expect(malformed).toEqual([])
  })

  it('ends the attributes at the first "} -->", like WordPress', () => {
    const { blocks } = parseBlockMarkup('<!-- wp:html {"a":"}"} /-->', false)
    expect(blocks[0]?.attributes).toEqual({ a: '}' })
  })

  it('replaces PHP inside attributes with a token, keeping the JSON valid', () => {
    const { blocks } = parseBlockMarkup(
      '<!-- wp:image {"id":<?php echo 1; ?>,"alt":"a <?= $b ?> c"} /-->',
      true
    )
    expect(blocks[0]?.attributes).toEqual({ id: PHP_TOKEN, alt: `a ${PHP_TOKEN} c` })
  })

  it('does not treat PHP in HTML templates as code', () => {
    const { blocks } = parseBlockMarkup("<?php echo '<!-- wp:x /-->'; ?>", false)
    expect(blocks).toHaveLength(1)
  })

  it('skips a delimiter that PHP builds or partly prints', () => {
    const source = "<?php echo '<!-- wp:paragraph -->'; ?>\n<!-- wp:image <?php echo $attrs; ?> -->"
    expect(parseBlockMarkup(source, true)).toEqual({ blocks: [], malformed: [] })
  })
})

describe('maskPhp', () => {
  const show = (text: string): string => text.replace(new RegExp(`${PHP_MASK}+`, 'g'), '|')

  it('keeps the length and masks every PHP region, including one that never closes', () => {
    const source = "a<?php echo '?>'; // x ?>b<?= 1 ?>c<?php\n/* ?> */ $d"
    const masked = maskPhp(source)
    expect(masked).toHaveLength(source.length)
    expect(show(masked)).toBe('a|b|c|')
  })

  it('ends a line comment at ?>', () => {
    expect(show(maskPhp('<?php // x ?>y'))).toBe('|y')
  })
})

describe('supportAttributes', () => {
  it('always allows lock, metadata, style and className', () => {
    expect(Object.keys(supportAttributes({})).sort()).toEqual([
      'className',
      'lock',
      'metadata',
      'style',
    ])
  })

  it('drops className when customClassName is false', () => {
    expect(supportAttributes({ customClassName: false }).className).toBeUndefined()
  })

  it('maps supports to the attributes they add', () => {
    const attributes = supportAttributes({
      align: true,
      anchor: true,
      ariaLabel: true,
      allowedBlocks: true,
      layout: true,
      color: { gradients: true },
      __experimentalBorder: { color: true },
      typography: { fontSize: true, __experimentalFontFamily: true, fitText: true },
      __experimentalSettings: true,
    })
    expect(Object.keys(attributes).sort()).toEqual(
      [
        'align',
        'allowedBlocks',
        'anchor',
        'ariaLabel',
        'backgroundColor',
        'borderColor',
        'className',
        'fitText',
        'fontFamily',
        'fontSize',
        'gradient',
        'layout',
        'lock',
        'metadata',
        'settings',
        'style',
        'textColor',
      ].sort()
    )
  })

  it('adds no colour attributes when both background and text are off', () => {
    const attributes = supportAttributes({ color: { background: false, text: false } })
    expect(attributes.backgroundColor).toBeUndefined()
  })
})

describe('typeProblem', () => {
  it('accepts any of a list of types, and unknown types', () => {
    expect(typeProblem(true, { type: ['string', 'boolean'] })).toBeUndefined()
    expect(typeProblem([], { type: 'rich-text' })).toBeUndefined()
    expect(typeProblem(null, { type: 'string' })).toBe('should be string, not null')
    expect(typeProblem({}, { type: 'array' })).toBe('should be array, not object')
  })
})

describe('core block snapshot', () => {
  const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))

  it('comes from the pinned @wordpress/block-library dev dependency', () => {
    expect(CORE_BLOCKS.source).toBe('@wordpress/block-library')
    expect(pkg.devDependencies['@wordpress/block-library']).toBe(CORE_BLOCKS.version)
  })

  it('matches what the refresh script builds (run `pnpm blocks:snapshot` after a bump)', async () => {
    const { buildSnapshot } = (await import('../../scripts/build-core-blocks.mjs')) as {
      buildSnapshot: () => unknown
    }
    expect(CORE_BLOCKS).toEqual(buildSnapshot())
  })

  it('has the common core blocks', () => {
    for (const name of ['core/paragraph', 'core/group', 'core/template-part', 'core/navigation']) {
      expect(CORE_BLOCKS.blocks[name], name).toBeDefined()
    }
  })

  it('is printed in the report so a stale snapshot is obvious', () => {
    const report = reviewTheme(makeTheme(goodBlockFiles()))
    expect(report.coreBlocks).toEqual({
      source: '@wordpress/block-library',
      version: CORE_BLOCKS.version,
    })
    expect(formatReport(report)).toContain(
      `Core blocks: @wordpress/block-library ${CORE_BLOCKS.version} (snapshot)`
    )
  })

  it('is registered after THEME-014', () => {
    const ids = RULES.map((r) => r.id)
    expect(ids.indexOf('THEME-015')).toBe(ids.indexOf('THEME-014') + 1)
  })
})
