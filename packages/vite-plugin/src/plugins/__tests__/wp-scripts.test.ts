import { describe, it, expect } from 'vitest'
import { wpGlobalFor, wpHandleFor, renderAssetPhp, planBlockJson } from '../wp-scripts'

describe('wpGlobalFor', () => {
  it('maps @wordpress packages to camelCased wp globals', () => {
    expect(wpGlobalFor('@wordpress/block-editor')).toBe('wp.blockEditor')
    expect(wpGlobalFor('@wordpress/server-side-render')).toBe('wp.serverSideRender')
    expect(wpGlobalFor('@wordpress/i18n')).toBe('wp.i18n')
  })
  it('maps React and the JSX runtime', () => {
    expect(wpGlobalFor('react')).toBe('React')
    expect(wpGlobalFor('react-dom')).toBe('ReactDOM')
    expect(wpGlobalFor('react/jsx-runtime')).toBe('ReactJSXRuntime')
  })
  it('returns null for bundled packages and ordinary npm modules', () => {
    expect(wpGlobalFor('@wordpress/icons')).toBeNull()
    expect(wpGlobalFor('clsx')).toBeNull()
  })
})

describe('wpHandleFor', () => {
  it('derives script handles', () => {
    expect(wpHandleFor('@wordpress/block-editor')).toBe('wp-block-editor')
    expect(wpHandleFor('react')).toBe('react')
    expect(wpHandleFor('react-dom')).toBe('react-dom')
    expect(wpHandleFor('react/jsx-runtime')).toBe('react-jsx-runtime')
    expect(wpHandleFor('@wordpress/icons')).toBeNull()
  })
})

describe('renderAssetPhp', () => {
  it('emits a sorted, de-duplicated dependency array and the version', () => {
    expect(renderAssetPhp(['wp-blocks', 'react-jsx-runtime', 'wp-blocks'], 'abc123')).toBe(
      "<?php return array( 'dependencies' => array( 'react-jsx-runtime', 'wp-blocks' ), 'version' => 'abc123' );\n"
    )
  })
})

describe('planBlockJson', () => {
  it('rewrites file: script sources to compiled .js and lists them', () => {
    const plan = planBlockJson({
      name: 'a/b',
      editorScript: 'file:./index.tsx',
      viewScript: ['file:./view.ts', 'wp-interactivity'],
      render: 'file:./render.php',
      style: 'file:./style.css',
      editorStyle: 'wp-edit-blocks',
    })
    expect(plan.blockJson.editorScript).toBe('file:./index.js')
    expect(plan.blockJson.viewScript).toEqual(['file:./view.js', 'wp-interactivity'])
    expect(plan.scripts).toEqual([
      { src: 'index.tsx', out: 'index.js' },
      { src: 'view.ts', out: 'view.js' },
    ])
    expect(plan.copies.sort()).toEqual(['render.php', 'style.css'])
  })
  it('compiles a .js source too and leaves non-file handles alone', () => {
    const plan = planBlockJson({
      name: 'a/b',
      script: 'file:./front.js',
      editorScript: 'my-handle',
    })
    expect(plan.blockJson.script).toBe('file:./front.js')
    expect(plan.blockJson.editorScript).toBe('my-handle')
    expect(plan.scripts).toEqual([{ src: 'front.js', out: 'front.js' }])
  })
  it('rejects a file: viewScriptModule instead of compiling it as a classic script', () => {
    expect(() => planBlockJson({ name: 'a/b', viewScriptModule: 'file:./view.ts' })).toThrow(
      /a\/b.*viewScriptModule.*not supported yet.*viewScript/s
    )
    expect(() =>
      planBlockJson({
        name: 'a/b',
        viewScriptModule: ['@wordpress/interactivity', 'file:./view.ts'],
      })
    ).toThrow(/viewScriptModule/)
  })
  it('leaves a viewScriptModule module id untouched and compiles nothing for it', () => {
    const plan = planBlockJson({ name: 'a/b', viewScriptModule: '@my/module' })
    expect(plan.blockJson.viewScriptModule).toBe('@my/module')
    expect(plan.scripts).toEqual([])
    expect(plan.copies).toEqual([])
  })
})
