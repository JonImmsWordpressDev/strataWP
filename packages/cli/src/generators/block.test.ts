import { describe, it, expect } from 'vitest'
import { generateBlock } from './block'

describe('generateBlock', () => {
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
    expect(index).toContain('registerBlockType(metadata.name')
    expect(index).toContain('save: () => null')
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
    expect(render).not.toMatch(/attributes; \?>\s+class=/)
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
      expect(render).toContain("'class' => 'p-4 bg-gray-100 rounded-lg'")
    })
  })
})
