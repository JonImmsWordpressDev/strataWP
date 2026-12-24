import { readFileSync } from 'node:fs'
import { check, type Options } from 'prettier'
import { describe, it, expect } from 'vitest'
import { generateBlock } from './block'

// The rules every new theme checks its code with (`format:check`).
const prettierRules = JSON.parse(
  readFileSync(new URL('../../templates/basic-theme/.prettierrc.json', import.meta.url), 'utf8')
) as Options

describe('generateBlock', () => {
  describe.each(['none', 'tailwind'] as const)('files pass the theme checks (%s)', (framework) => {
    it.each([
      {},
      { js: true },
      { static: true },
      { static: true, js: true },
      { viewScript: true },
      { viewScript: true, js: true },
      { interactive: true },
      { interactive: true, js: true },
      { phpOnly: true, attributes: ['title:string', 'count:integer'] },
    ])('%j', async (flags) => {
      const { files } = generateBlock({
        name: 'opening-hours-of-the-shop',
        namespace: 'my-longer-theme-name',
        category: 'widgets',
        styleFramework: framework,
        ...flags,
      })
      for (const { path, content } of files) {
        if (path.endsWith('.php')) {
          // WordPress coding standards: tabs, and a reason for output it can't see is escaped.
          expect(content).not.toMatch(/^ +[^ *]/m)
          expect(content).not.toMatch(
            /echo (\$block_wrapper|wp_interactivity)[^\n]*(?<!Escaped )\?>/i
          )
        } else {
          const ok = await check(content, { ...prettierRules, filepath: path })
          expect(ok, `${path}:\n${content}`).toBe(true)
        }
      }
    })
  })

  it('turns a slug into a readable title', () => {
    for (const phpOnly of [false, true]) {
      const result = generateBlock({
        name: 'opening-hours',
        type: 'dynamic',
        namespace: 'demo',
        category: 'widgets',
        styleFramework: 'none',
        phpOnly,
      } as Parameters<typeof generateBlock>[0])
      const json = JSON.parse(result.files.find((f) => f.path.endsWith('block.json'))!.content)
      expect(json.name).toBe('demo/opening-hours')
      expect(json.title).toBe('Opening Hours')
      expect(json.description).toBe('Opening Hours block')
    }
  })

  it('emits block.json, edit.tsx, render.php, and style.css', () => {
    const result = generateBlock({
      name: 'Hero',
      namespace: 'my-theme',
      category: 'common',
      styleFramework: 'none',
    })
    const paths = result.files.map((f) => f.path)
    expect(paths).toContain('src/blocks/hero/block.json')
    expect(paths).toContain('src/blocks/hero/index.tsx')
    expect(paths).toContain('src/blocks/hero/edit.tsx')
    expect(paths).toContain('src/blocks/hero/render.php')
    expect(paths).toContain('src/blocks/hero/style.css')
  })

  it('block.json declares a dynamic render callback (render.php) — every block is dynamic', () => {
    const result = generateBlock({
      name: 'Hero',
      namespace: 'my-theme',
      category: 'common',
      styleFramework: 'none',
    })
    const blockJson = result.files.find((f) => f.path.endsWith('block.json'))!
    const parsed = JSON.parse(blockJson.content)
    expect(parsed.render).toBe('file:./render.php')
  })

  it('render.php is a functional dynamic template (wrapper attributes + escaped, text-domained output)', () => {
    const result = generateBlock({
      name: 'Hero',
      namespace: 'my-theme',
      category: 'common',
      styleFramework: 'none',
    })
    const render = result.files.find((f) => f.path.endsWith('render.php'))!
    expect(render.content).toContain('<?php')
    expect(render.content).toContain('get_block_wrapper_attributes()')
    expect(render.content).toContain("esc_html__( 'Hero', 'my-theme' )")
  })

  it('block.json uses apiVersion 3', () => {
    const result = generateBlock({
      name: 'Testimonial',
      namespace: 'demo',
      category: 'text',
      styleFramework: 'none',
    })
    const blockJson = result.files.find((f) => f.path.endsWith('block.json'))!
    const parsed = JSON.parse(blockJson.content)
    expect(parsed.apiVersion).toBe(3)
  })

  it('block.json name is ${namespace}/${slug}', () => {
    const result = generateBlock({
      name: 'Call To Action',
      namespace: 'my-theme',
      category: 'common',
      styleFramework: 'none',
    })
    const blockJson = result.files.find((f) => f.path.endsWith('block.json'))!
    const parsed = JSON.parse(blockJson.content)
    expect(parsed.name).toBe('my-theme/call-to-action')
  })

  it('parameterises the namespace — does NOT hardcode stratawp/', () => {
    const result = generateBlock({
      name: 'Banner',
      namespace: 'forge-basic',
      category: 'media',
      styleFramework: 'none',
    })
    const blockJson = result.files.find((f) => f.path.endsWith('block.json'))!
    expect(blockJson.content).not.toContain('"name": "stratawp/')
    expect(blockJson.content).toContain('"name": "forge-basic/banner"')
  })

  it('style.css references the namespaced class', () => {
    const result = generateBlock({
      name: 'Card',
      namespace: 'my-theme',
      category: 'common',
      styleFramework: 'none',
    })
    const css = result.files.find((f) => f.path.endsWith('style.css'))!
    // Should use wp-block-{namespace}-{slug} convention
    expect(css.content).toContain('wp-block-my-theme-card')
  })

  it('returns messages for the CLI layer', () => {
    const result = generateBlock({
      name: 'Hero',
      namespace: 'test',
      category: 'common',
      styleFramework: 'none',
    })
    expect(Array.isArray(result.messages)).toBe(true)
    expect(result.messages.length).toBeGreaterThan(0)
  })

  it('does not throw for valid inputs (pure)', () => {
    expect(() =>
      generateBlock({
        name: 'Safe',
        namespace: 'test',
        category: 'common',
        styleFramework: 'none',
      })
    ).not.toThrow()
  })

  const opts = (styleFramework: 'none' | 'tailwind' | 'unocss') => ({
    name: 'Hero',
    namespace: 'my-theme',
    category: 'common',
    styleFramework,
  })
  const file = (r: ReturnType<typeof generateBlock>, p: string) =>
    r.files.find((f) => f.path.endsWith(p))!.content

  it('index.tsx registers the block dynamically', () => {
    const index = file(generateBlock(opts('none')), '/index.tsx')
    expect(index).toContain('registerBlockType(metadata as BlockConfiguration<HeroAttributes>, {')
    expect(index).toContain('save: () => null')
  })

  it('index.js registers by name, without a type cast', () => {
    const index = file(generateBlock({ ...opts('none'), js: true }), '/index.js')
    expect(index).toContain('registerBlockType(metadata.name, {')
    expect(index).not.toContain('BlockConfiguration')
  })

  it('block.json editorScript is the index entry', () => {
    const json = JSON.parse(file(generateBlock(opts('none')), '/block.json'))
    expect(json.editorScript).toBe('file:./index.tsx')
  })

  it('framework classes go through get_block_wrapper_attributes, never a second class attribute', () => {
    const render = file(generateBlock(opts('tailwind')), '/render.php')
    expect(render).toContain(
      "get_block_wrapper_attributes( array( 'class' => 'p-4 bg-gray-100 rounded-lg' ) )"
    )
    expect(render).not.toMatch(/class=(?!"text-2xl)/)
  })

  describe('interactive', () => {
    const generate = (interactive?: boolean) =>
      generateBlock({
        name: 'Faq Toggle',
        namespace: 'my-theme',
        category: 'common',
        styleFramework: 'none',
        interactive,
      })
    const file = (result: ReturnType<typeof generate>, suffix: string) =>
      result.files.find((f) => f.path.endsWith(suffix))

    it('adds no view module by default', () => {
      const result = generate()
      expect(file(result, 'view.ts')).toBeUndefined()
      const blockJson = JSON.parse(file(result, 'block.json')!.content)
      expect(blockJson.viewScriptModule).toBeUndefined()
      expect(blockJson.supports.interactivity).toBeUndefined()
      expect(file(result, 'render.php')!.content).not.toContain('data-wp-')
    })

    it('declares the view module and interactivity support in block.json', () => {
      const blockJson = JSON.parse(file(generate(true), 'block.json')!.content)
      expect(blockJson.viewScriptModule).toBe('file:./view.ts')
      expect(blockJson.supports.interactivity).toBe(true)
      expect(blockJson.render).toBe('file:./render.php')
      expect(blockJson.editorScript).toBe('file:./index.tsx')
    })

    it('emits a view.ts store under the block name', () => {
      const result = generate(true)
      const view = file(result, 'src/blocks/faq-toggle/view.ts')!
      expect(view.content).toContain("from '@wordpress/interactivity'")
      expect(view.content).toContain("store('my-theme/faq-toggle'")
      expect(view.content).toContain('actions: {')
      expect(view.content).toContain('toggle()')
      expect(result.messages).toContain('  src/blocks/faq-toggle/view.ts')
    })

    it('render.php wires the store with directives and an accessible toggle', () => {
      const render = file(generate(true), 'render.php')!.content
      expect(render).toContain("'data-wp-interactive' => 'my-theme/faq-toggle'")
      expect(render).toContain("wp_interactivity_data_wp_context( array( 'isOpen' => false ) )")
      expect(render).toContain('data-wp-on--click="actions.toggle"')
      expect(render).toContain('data-wp-bind--aria-expanded="context.isOpen"')
      expect(render).toContain('data-wp-bind--hidden="!context.isOpen"')
      expect(render).toContain('aria-controls="<?php echo esc_attr( $panel_id ); ?>"')
      expect(render).toContain('get_block_wrapper_attributes(')
    })

    it('keeps the framework wrapper classes', () => {
      const render = generateBlock({
        name: 'Faq Toggle',
        namespace: 'my-theme',
        category: 'common',
        styleFramework: 'tailwind',
        interactive: true,
      }).files.find((f) => f.path.endsWith('render.php'))!.content
      expect(render).toMatch(/'class' +=> 'p-4 bg-gray-100 rounded-lg'/)
    })
  })

  describe('options', () => {
    const generate = (extra: Partial<Parameters<typeof generateBlock>[0]> = {}) =>
      generateBlock({
        name: 'Promo Card',
        namespace: 'my-theme',
        category: 'common',
        styleFramework: 'none',
        ...extra,
      })
    const paths = (result: ReturnType<typeof generate>) =>
      result.files.map((f) => f.path.replace('src/blocks/promo-card/', ''))
    const content = (result: ReturnType<typeof generate>, name: string) =>
      result.files.find((f) => f.path === `src/blocks/promo-card/${name}`)?.content
    const blockJson = (result: ReturnType<typeof generate>) =>
      JSON.parse(content(result, 'block.json')!)

    it('keeps the TypeScript dynamic block as the default', () => {
      expect(paths(generate())).toEqual([
        'block.json',
        'index.tsx',
        'edit.tsx',
        'block-attributes.ts',
        'render.php',
        'style.css',
      ])
    })

    it('--js writes plain JavaScript files and points block.json at index.js', () => {
      const result = generate({ js: true })
      expect(paths(result)).toEqual([
        'block.json',
        'index.js',
        'edit.jsx',
        'render.php',
        'style.css',
      ])
      expect(blockJson(result).editorScript).toBe('file:./index.js')
      for (const file of result.files) {
        expect(file.content).not.toMatch(/: (string|boolean)\b|interface |<[A-Z]\w*>\(/)
      }
      expect(content(result, 'index.js')).toContain("import Edit from './edit'")
    })

    it('--static writes save.tsx and no render.php, and registers save', () => {
      const result = generate({ static: true })
      expect(paths(result)).toEqual([
        'block.json',
        'index.tsx',
        'edit.tsx',
        'block-attributes.ts',
        'save.tsx',
        'style.css',
      ])
      const json = blockJson(result)
      expect(json.render).toBeUndefined()
      expect(json.editorScript).toBe('file:./index.tsx')
      const index = content(result, 'index.tsx')!
      expect(index).toContain("import save from './save'")
      expect(index).not.toContain('save: () => null')
      const save = content(result, 'save.tsx')!
      expect(save).toContain('useBlockProps.save(')
      expect(save).toContain('<h3>Promo Card</h3>')
    })

    it('--static keeps the framework classes in saved markup', () => {
      const save = content(generate({ static: true, styleFramework: 'tailwind' }), 'save.tsx')!
      expect(save).toContain("useBlockProps.save({ className: 'p-4 bg-gray-100 rounded-lg' })")
      expect(save).toContain('className="text-2xl font-bold mb-2"')
    })

    it('--static --js writes save.jsx', () => {
      const result = generate({ static: true, js: true })
      expect(paths(result)).toEqual(['block.json', 'index.js', 'edit.jsx', 'save.jsx', 'style.css'])
    })

    it('--view-script adds a classic view.ts as viewScript, not a module', () => {
      const result = generate({ viewScript: true })
      expect(paths(result)).toContain('view.ts')
      const json = blockJson(result)
      expect(json.viewScript).toBe('file:./view.ts')
      expect(json.viewScriptModule).toBeUndefined()
      expect(json.supports.interactivity).toBeUndefined()
      expect(json.render).toBe('file:./render.php')
      const view = content(result, 'view.ts')!
      expect(view).not.toMatch(/^import /m)
      expect(view).toContain("const selector = '.wp-block-my-theme-promo-card'")
      expect(view).toContain('querySelectorAll<HTMLElement>(selector)')
      expect(result.messages).toContain('  src/blocks/promo-card/view.ts')
    })

    it('--view-script --js writes view.js', () => {
      const result = generate({ viewScript: true, js: true })
      expect(blockJson(result).viewScript).toBe('file:./view.js')
      expect(content(result, 'view.js')).toContain('querySelectorAll(selector)')
    })

    it('--view-script works with --static', () => {
      const result = generate({ viewScript: true, static: true })
      expect(paths(result)).toEqual([
        'block.json',
        'index.tsx',
        'edit.tsx',
        'block-attributes.ts',
        'save.tsx',
        'style.css',
        'view.ts',
      ])
    })

    it('--interactive --js writes an untyped view.js module', () => {
      const result = generate({ interactive: true, js: true })
      expect(blockJson(result).viewScriptModule).toBe('file:./view.js')
      const view = content(result, 'view.js')!
      expect(view).toContain('getContext()')
      expect(view).not.toContain('interface')
    })

    it('rejects --interactive with --static or --view-script', () => {
      expect(() => generate({ interactive: true, static: true })).toThrow(/cannot be static/)
      expect(() => generate({ interactive: true, viewScript: true })).toThrow(/Pick one/)
    })

    it('lists every written file in messages', () => {
      const result = generate({ static: true, viewScript: true, js: true })
      expect(result.messages.slice(1)).toEqual(result.files.map((f) => `  ${f.path}`))
    })

    it('--php-only writes block.json, render.php and style.css, and no script', () => {
      const result = generate({ phpOnly: true })
      expect(paths(result)).toEqual(['block.json', 'render.php', 'style.css'])
      const json = blockJson(result)
      expect(json.apiVersion).toBe(3)
      expect(json.supports.autoRegister).toBe(true)
      expect(json.render).toBe('file:./render.php')
      expect(json.editorScript).toBeUndefined()
      expect(json.attributes).toEqual({})
      expect(content(result, 'render.php')).toContain('get_block_wrapper_attributes()')
      expect(result.messages.slice(1)).toEqual(result.files.map((f) => `  ${f.path}`))
    })

    it('--php-only --attr adds typed attributes to block.json and documents them in render.php', () => {
      const result = generate({
        phpOnly: true,
        attributes: ['title:string', 'count:integer', 'showIcon:boolean', 'ratio:number'],
      })
      expect(blockJson(result).attributes).toEqual({
        title: { type: 'string' },
        count: { type: 'integer' },
        showIcon: { type: 'boolean' },
        ratio: { type: 'number' },
      })
      expect(content(result, 'render.php')).toContain(" * - $attributes['title'] (string)")
    })

    it('rejects --php-only with any script option', () => {
      expect(() => generate({ phpOnly: true, js: true })).toThrow(/--js/)
      expect(() => generate({ phpOnly: true, static: true })).toThrow(/--static/)
      expect(() => generate({ phpOnly: true, interactive: true })).toThrow(/--interactive/)
      expect(() => generate({ phpOnly: true, viewScript: true })).toThrow(/--view-script/)
    })

    it('rejects --attr without --php-only, and malformed or repeated attributes', () => {
      expect(() => generate({ attributes: ['title:string'] })).toThrow(/only for --php-only/)
      expect(() => generate({ phpOnly: true, attributes: ['title'] })).toThrow(/name:type/)
      expect(() => generate({ phpOnly: true, attributes: ['title:array'] })).toThrow(/one of/)
      expect(() => generate({ phpOnly: true, attributes: ['2nd:string'] })).toThrow(/start with/)
      expect(() => generate({ phpOnly: true, attributes: ['a:string', 'a:number'] })).toThrow(
        /twice/
      )
    })
  })
})
