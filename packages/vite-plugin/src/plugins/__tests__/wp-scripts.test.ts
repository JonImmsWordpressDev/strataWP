import { describe, it, expect } from 'vitest'
import {
  wpGlobalFor,
  wpHandleFor,
  wpModuleIdFor,
  renderAssetPhp,
  renderModuleAssetPhp,
  planBlockJson,
} from '../wp-scripts'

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

describe('wpModuleIdFor', () => {
  it('keeps @wordpress script modules as their own module id', () => {
    expect(wpModuleIdFor('@wordpress/interactivity')).toBe('@wordpress/interactivity')
    expect(wpModuleIdFor('@wordpress/interactivity-router')).toBe('@wordpress/interactivity-router')
  })
  it('returns null for bundled packages, React and ordinary npm modules', () => {
    expect(wpModuleIdFor('@wordpress/icons')).toBeNull()
    expect(wpModuleIdFor('react')).toBeNull()
    expect(wpModuleIdFor('clsx')).toBeNull()
  })
})

describe('renderModuleAssetPhp', () => {
  it('lists static ids sorted, then dynamic ids as dynamic imports', () => {
    expect(
      renderModuleAssetPhp(
        ['@wordpress/interactivity', '@wordpress/a11y', '@wordpress/interactivity'],
        ['@wordpress/interactivity-router'],
        'abc123'
      )
    ).toBe(
      "<?php return array( 'dependencies' => array( '@wordpress/a11y', '@wordpress/interactivity', " +
        "array( 'id' => '@wordpress/interactivity-router', 'import' => 'dynamic' ) ), 'version' => 'abc123' );\n"
    )
  })
  it('lists an id imported both ways once, as static', () => {
    expect(renderModuleAssetPhp(['@wordpress/a11y'], ['@wordpress/a11y'], 'v')).toBe(
      "<?php return array( 'dependencies' => array( '@wordpress/a11y' ), 'version' => 'v' );\n"
    )
  })
  it('writes an empty array with no dependencies', () => {
    expect(renderModuleAssetPhp([], [], 'v')).toBe(
      "<?php return array( 'dependencies' => array(), 'version' => 'v' );\n"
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
  it('plans a file: viewScriptModule as a script module and rewrites it', () => {
    const plan = planBlockJson({
      name: 'a/b',
      editorScript: 'file:./index.tsx',
      viewScriptModule: 'file:./view.ts',
    })
    expect(plan.blockJson.viewScriptModule).toBe('file:./view.js')
    expect(plan.modules).toEqual([{ src: 'view.ts', out: 'view.js' }])
    expect(plan.scripts).toEqual([{ src: 'index.tsx', out: 'index.js' }])
  })
  it('rewrites only the file: entries of a viewScriptModule array', () => {
    const plan = planBlockJson({
      name: 'a/b',
      viewScriptModule: ['@my/module', 'file:./view.ts'],
    })
    expect(plan.blockJson.viewScriptModule).toEqual(['@my/module', 'file:./view.js'])
    expect(plan.modules).toEqual([{ src: 'view.ts', out: 'view.js' }])
  })
  it('rejects one source used as both a classic script and a script module', () => {
    expect(() =>
      planBlockJson({
        name: 'a/b',
        viewScript: 'file:./view.ts',
        viewScriptModule: 'file:./view.ts',
      })
    ).toThrow(/a\/b.*view\.ts.*both as a classic script and as a script module/s)
  })
  it('rejects two sources that compile to the same file', () => {
    expect(() =>
      planBlockJson({
        name: 'a/b',
        viewScript: 'file:./view.js',
        viewScriptModule: 'file:./view.ts',
      })
    ).toThrow(/"view\.js" and "view\.ts" both compile to "view\.js"/)
  })
  it('leaves a viewScriptModule module id untouched and compiles nothing for it', () => {
    const plan = planBlockJson({ name: 'a/b', viewScriptModule: '@my/module' })
    expect(plan.blockJson.viewScriptModule).toBe('@my/module')
    expect(plan.scripts).toEqual([])
    expect(plan.modules).toEqual([])
    expect(plan.copies).toEqual([])
  })
})
