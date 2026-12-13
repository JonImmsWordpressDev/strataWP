# Editor Parity Phase 1 (Make Custom Blocks Work) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every custom block registers, runs in the editor and survives a release build, and the theme's own `src/js/editor.ts` actually loads in the editor.

**Architecture:** The vite-plugin compiles each block's scripts (and the theme's `editor.ts`) as classic IIFE scripts with `@wordpress/*` and React mapped to WordPress's globals. It writes them with a WordPress `.asset.php` into `dist/blocks/<name>/` (and `dist/editor/`), next to a rewritten `block.json`, `render.php` and CSS. `inc/blocks-generated.php` becomes a data file that returns the list of block directory names. The core `Blocks` component registers those from `dist/blocks` inside its own `init` callback, for the parent theme and a child theme. Core `Assets` enqueues `dist/editor/editor.js` on `enqueue_block_editor_assets`.

**Tech Stack:** TypeScript, Vite 5 (`build()` API, lib/IIFE mode), Vitest, PHP 8.1, PHPUnit 10 + Brain Monkey, WordPress 6.7+.

**Spec:** `docs/superpowers/specs/2026-12-12-editor-parity-design.md` (phase 1).

## Global Constraints

- WordPress floor 6.7 and PHP 8.1 (`Requires at least: 6.7`, `Requires PHP: 8.1`).
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs.
- `pnpm review` stays at 0 errors and 0 warnings on all three examples and all three templates, without `review.rules` or `review.ignore`.
- `pnpm ai:check` passes (lint, format:check, typecheck, test, review). Core: `composer phpcs`, `composer phpstan` (level 5, no new baseline entries) and `composer test` pass in `packages/core`.
- Every change to `examples/<x>-theme` is mirrored in `packages/cli/templates/<x>-theme`, and the reverse.
- Blocks stay dynamic: `render.php`, with no saved markup (`save: () => null`).
- No new third-party dependency in this phase. The `@wordpress/*` external mapping is in-house. The exception is `@wordpress/server-side-render` as a theme devDependency for types only: it is a first-party WordPress package that never ships, since it is external at runtime.
- No mention of external projects or competitors in code, comments, docs, commits or branch names.
- Core is vendored. New core behaviour must keep working when a theme still has an old-style `inc/blocks-generated.php`.

## Review Focus

1. **A child theme is active:** the parent's blocks still register, and a child shipping its own `inc/blocks-generated.php` registers its blocks too. Pinned in Task 3.
2. **An old-style generated file** (declares `StrataWP\Blocks\register_blocks()` and hooks `init`) still registers its blocks instead of silently doing nothing. Pinned in Task 3.
3. **`dist/blocks/<name>` is missing** (the theme was never built): no PHP notice and no fatal error; that block is skipped. Pinned in Task 3.
4. **`pnpm dev` on a fresh clone with no `dist/`:** blocks and the editor script are compiled when the dev server starts and recompiled when a file under `src/blocks/` changes, so the editor is never empty in dev. Pinned in Task 2.
5. **`block.json` script fields other than `editorScript`** (`script`, `viewScript`, an array value, a `.js` source, or a handle that is not `file:`) are compiled or left alone correctly, never dropped. Pinned in Task 1.

---

### Task 1: WordPress script helpers (pure)

**Files:**
- Create: `packages/vite-plugin/src/plugins/wp-scripts.ts`
- Test: `packages/vite-plugin/src/plugins/__tests__/wp-scripts.test.ts`

**Interfaces:**
- Produces:
  - `wpGlobalFor(id: string): string | null`
  - `wpHandleFor(id: string): string | null`
  - `renderAssetPhp(dependencies: string[], version: string): string`
  - `planBlockJson(meta: Record<string, unknown>): { blockJson: Record<string, unknown>; scripts: Array<{ src: string; out: string }>; copies: string[] }`
  - `BUNDLED_WP_PACKAGES: readonly string[]` (`['@wordpress/icons', '@wordpress/interface', '@wordpress/dataviews']`)

- [ ] **Step 1: Write the failing tests**

```ts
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
    const plan = planBlockJson({ name: 'a/b', script: 'file:./front.js', editorScript: 'my-handle' })
    expect(plan.blockJson.script).toBe('file:./front.js')
    expect(plan.blockJson.editorScript).toBe('my-handle')
    expect(plan.scripts).toEqual([{ src: 'front.js', out: 'front.js' }])
  })
})
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `pnpm --filter @stratawp/vite-plugin exec vitest run src/plugins/__tests__/wp-scripts.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `wp-scripts.ts`**

- Script fields: `editorScript`, `script`, `viewScript`, `viewScriptModule`. Each may be a string or a string array.
- Copy fields (`file:` values copied unchanged): `render`, `style`, `editorStyle`, `viewStyle`.
- Strip `file:./` to get the relative path. The out name is the src basename with the extension replaced by `.js`.
- `renderAssetPhp` uses single-quoted PHP strings and the exact format in the test.

- [ ] **Step 4: Run the tests and confirm they pass** (same command; expected PASS).

- [ ] **Step 5: Commit**

```bash
git add packages/vite-plugin/src/plugins/wp-scripts.ts packages/vite-plugin/src/plugins/__tests__/wp-scripts.test.ts
git commit -m "feat(vite-plugin): add WordPress script global, handle and asset helpers"
```

### Task 2: Compile blocks and the editor script into `dist/`

**Files:**
- Create: `packages/vite-plugin/src/plugins/compile-wp-script.ts`
- Modify: `packages/vite-plugin/src/plugins/blocks.ts` (build in `closeBundle` and on dev-server start; data-file generation)
- Modify: `packages/vite-plugin/src/types.ts` (`BlockOptions.editorScript`)
- Test: `packages/vite-plugin/src/plugins/__tests__/compile-wp-script.test.ts`, `packages/vite-plugin/src/plugins/__tests__/blocks.test.ts`

**Interfaces:**
- Consumes: Task 1's `wpGlobalFor`, `wpHandleFor`, `renderAssetPhp` and `planBlockJson`.
- Produces:
  - `compileWpScript(opts: { root: string; entry: string; outFile: string }): Promise<{ dependencies: string[]; version: string }>`. It writes `outFile` and `outFile.replace(/\.js$/, '.asset.php')`.
  - `buildBlocks(root: string, blocks: Array<BlockMetadata & { _dir: string }>, editorScript: string | false): Promise<void>`
  - Output layout:
    - `dist/blocks/<basename(_dir)>/` with `block.json`, the compiled scripts and their `.asset.php`, and the copies.
    - `dist/editor/editor.js` and `dist/editor/editor.asset.php`, when `editorScript` exists.
  - `inc/blocks-generated.php` now reads `<?php\n// Generated by @stratawp/vite-plugin. Do not edit.\nreturn array( 'feature-card', 'hero' );\n` (sorted basenames).
  - `BlockOptions.editorScript?: string | false`, default `'src/js/editor.ts'`.

- [ ] **Step 1: Write the failing tests**

In `compile-wp-script.test.ts`, use a temp dir with `entry.tsx`:

```tsx
import { registerBlockType } from '@wordpress/blocks'
import { useBlockProps } from '@wordpress/block-editor'
import '../style.css'
registerBlockType('t/x', { edit: () => <div {...useBlockProps()}>x</div>, save: () => null })
```

Assertions:
- `it('emits a classic script that reads wp globals')`: the output contains `wp.blocks` and `wp.blockEditor`, does not match `/^\s*import\s/m`, and contains no `export`.
- `it('writes the asset file with sorted handles')`: `.asset.php` equals `renderAssetPhp(['react-jsx-runtime', 'wp-block-editor', 'wp-blocks'], version)`, and `version` matches `/^[a-f0-9]{20}$/`.
- `it('is deterministic')`: two runs produce byte-identical JS and asset files.

In `blocks.test.ts`, update the existing determinism test to expect the data-file format (`return array( 'accordion', 'cta', 'hero', 'team-members' );`) and add:
- `it('writes dist/blocks/<name> with rewritten block.json, compiled script and copies')`: the fixture block has `editorScript: 'file:./index.tsx'`, `render.php` and `style.css`.
- `it('skips the editor script when the entry does not exist')`: there is no `dist/editor`.
- `it('builds when the dev server starts and rebuilds on a src/blocks change')`: call `configureServer` with a fake server (watcher as an EventEmitter, `ws.send` spy) and assert that `dist/blocks/hero/index.js` exists. Then emit `change` for `src/blocks/hero/index.tsx` and assert it was rebuilt (mtime or content) and `ws.send` received `{ type: 'full-reload' }`.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `pnpm --filter @stratawp/vite-plugin exec vitest run src/plugins/__tests__/compile-wp-script.test.ts src/plugins/__tests__/blocks.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `compileWpScript`**

- Call `build()` from `vite` with `configFile: false`, `plugins: []`, `logLevel: 'silent'` and `root`.
- Use `build.lib: { entry, formats: ['iife'], name: '__stratawpBlock' }` and `build.write: false`.
- Set `esbuild: { jsx: 'automatic', jsxImportSource: 'react' }`.
- In `rollupOptions`:
  - `external: (id) => wpGlobalFor(id) !== null`
  - `output.globals: (id) => wpGlobalFor(id)!`
- From the output, take the `chunk` entry and ignore CSS assets.
- Dependencies are `chunk.imports.map(wpHandleFor).filter(Boolean)`.
- The version is the first 20 hex characters of the SHA-256 of `chunk.code`.
- Write both files, creating directories as needed.

- [ ] **Step 4: Implement `buildBlocks` and wire it into `strataWPBlocks`**

- In `closeBundle` (build only), call `buildBlocks`.
- In `configureServer`, call it once, then debounce rebuilds (100ms) on watcher changes under `dir`, followed by a `full-reload`.
- `generateBlockRegistration` returns the data-file format above.

- [ ] **Step 5: Run the vite-plugin tests and confirm they pass**

Run: `pnpm --filter @stratawp/vite-plugin test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/vite-plugin/src/plugins/compile-wp-script.ts packages/vite-plugin/src/plugins/blocks.ts packages/vite-plugin/src/types.ts packages/vite-plugin/src/plugins/__tests__/compile-wp-script.test.ts packages/vite-plugin/src/plugins/__tests__/blocks.test.ts
git commit -m "feat(vite-plugin): compile blocks and the editor script to dist with WordPress asset files"
```

### Task 3: Core `Blocks` registers from `dist/blocks`, for parent and child

**Files:**
- Modify: `packages/core/src/Components/Blocks.php`
- Test: `packages/core/tests/Unit/BlocksTest.php` (new), with fixture dirs created in a temp dir by the test

**Interfaces:**
- Consumes: the Task 2 data-file format and `dist/blocks/<name>/block.json`.
- Produces:
  - `Blocks::register_blocks(): void` (still hooked on `init`)
  - `protected function theme_roots(): array`, which returns `array_unique( array( get_template_directory(), get_stylesheet_directory() ) )`
  - `protected function register_from_root( string $root ): void`

- [ ] **Step 1: Write the failing tests**

Use Brain Monkey and stub `get_template_directory` / `get_stylesheet_directory` to temp dirs.

- `test_registers_each_listed_block_from_dist`: the generated file returns `array( 'hero', 'feature-card' )` and both `dist/blocks/*/block.json` exist. `register_block_type` is expected once with `<root>/dist/blocks/hero` and once with `<root>/dist/blocks/feature-card`.
- `test_skips_a_listed_block_whose_dist_folder_is_missing`: only `hero` is built, so `register_block_type` is called once, and `_doing_it_wrong` is never called.
- `test_registers_parent_and_child_blocks`: the template dir lists `hero` and the stylesheet dir lists `child-card`, so both are registered from their own roots.
- `test_same_root_is_processed_once`: when the template and stylesheet dirs are the same, `register_block_type` is called once per block.
- `test_legacy_generated_file_still_registers`: the generated file declares `namespace StrataWP\Blocks; function register_blocks() { \register_block_type( 'legacy/x' ); } add_action( 'init', __NAMESPACE__ . '\register_blocks' );` with no return. Expect `register_block_type('legacy/x')` once, and that `Blocks` calls the function directly.
- `test_hooks_register_blocks_on_init`: `initialize()` adds `init` → `register_blocks`.

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `cd packages/core && composer test -- --filter BlocksTest`
Expected: FAIL.

- [ ] **Step 3: Implement**

- `register_from_root` uses `require` (not `require_once`) on `<root>/inc/blocks-generated.php`.
- If the result is an array, register each entry as `<root>/dist/blocks/<name>` when `file_exists( .../block.json )`.
- Otherwise, if `function_exists( 'StrataWP\Blocks\register_blocks' )`, call it once. Guard with a static flag so a second root can't call it twice.
- Sanitise each name with `sanitize_file_name` before building the path.

- [ ] **Step 4: Run the core checks and confirm they pass**

Run: `cd packages/core && composer test && composer phpcs && composer phpstan`
Expected: all pass, with no new PHPStan baseline entries.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/Components/Blocks.php packages/core/tests/Unit/BlocksTest.php
git commit -m "fix(core): register blocks inside the init callback, from dist, for parent and child themes"
```

### Task 4: Core `Assets` loads the theme's editor script

**Files:**
- Modify: `packages/core/src/Components/Assets.php` (new `enqueue_editor_script`, hooked on `enqueue_block_editor_assets`; update the "Assets does not load editor JS" comment)
- Test: `packages/core/tests/Unit/AssetsTest.php`

**Interfaces:**
- Consumes: Task 2's `dist/editor/editor.js` and `dist/editor/editor.asset.php`.
- Produces: `Assets::enqueue_editor_script(): void`, which uses the script handle `stratawp-editor-script`.

- [ ] **Step 1: Write the failing tests**

- `test_editor_script_enqueued_with_asset_dependencies`: with a temp theme dir holding `dist/editor/editor.asset.php` that returns `array( 'dependencies' => array( 'wp-blocks' ), 'version' => 'v1' )`, expect `wp_enqueue_script( 'stratawp-editor-script', <uri>/dist/editor/editor.js, array( 'wp-blocks' ), 'v1', true )`.
- `test_editor_script_skipped_when_not_built`: no asset file, so `wp_enqueue_script` is never called.
- `test_editor_script_hooked_on_block_editor_assets`.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `cd packages/core && composer test -- --filter AssetsTest`. Expected: FAIL.

- [ ] **Step 3: Implement**

Resolve the path with `get_template_directory()` and the URI with `get_template_directory_uri()`, matching how `Assets` already resolves `dist/`.

- [ ] **Step 4: Run the core checks and confirm they pass** (as in Task 3).

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/Components/Assets.php packages/core/tests/Unit/AssetsTest.php
git commit -m "feat(core): load the theme's compiled editor script in the block editor"
```

### Task 5: Theme blocks: register, preview and render formatting

**Files (each example, mirrored in its template):**
- Create: `src/blocks/hero/index.tsx` and `src/blocks/feature-card/index.tsx` in all six themes
- Modify: `src/blocks/{hero,feature-card}/block.json` (`editorScript` → `file:./index.tsx`), all six themes
- Modify: `src/blocks/{hero,feature-card}/render.php` (RichText fields through `wp_kses_post`), all six themes
- Modify: `src/blocks/{portfolio-grid,team-members}/index.tsx` (advanced) and `src/blocks/{featured-products,product-categories}/index.tsx` (store): example and template
- Modify: `package.json` of advanced and store (example and template), adding `"@wordpress/server-side-render"` to devDependencies alongside the existing `@wordpress/*` ranges
- Modify: regenerated `inc/blocks-generated.php` in all six themes (via `pnpm build`)
- Test: `packages/cli/src/blocks-consistency.test.ts` (new)

**Interfaces:**
- Consumes: the Task 2 build and the Task 3 registration.
- Produces: `index.tsx` per block, calling `registerBlockType( metadata.name, { edit: Edit, save: () => null } )`, with `import metadata from './block.json'` and `import Edit from './edit'`.

- [ ] **Step 1: Write the failing test**

In `blocks-consistency.test.ts`, iterate over every `src/blocks/*/block.json` in `examples/*` and `packages/cli/templates/*`:

- `it('editorScript points at an existing entry that registers the block')`: the `file:` target exists, and that file (or a file it imports) contains `registerBlockType`.
- `it('hero and feature-card print RichText fields through wp_kses_post')`: `render.php` contains `wp_kses_post( $block_title )` and `wp_kses_post( $description )`. For hero it also contains `wp_kses_post( $button_text )`, and contains no `esc_html( $block_title )`.
- `it('query blocks preview with ServerSideRender')`: for `portfolio-grid`, `team-members`, `featured-products` and `product-categories`, `index.tsx` imports `@wordpress/server-side-render`, passes `EmptyResponsePlaceholder`, and contains no `block-placeholder`.
- `it('blocks-generated.php is the data-file format')`: matches `/^<\?php\n\/\/ Generated by @stratawp\/vite-plugin\. Do not edit\.\nreturn array\( .* \);\n$/`.

- [ ] **Step 2: Run the test and confirm it fails.** Run: `pnpm --filter @stratawp/cli exec vitest run src/blocks-consistency.test.ts`. Expected: FAIL.

- [ ] **Step 3: Make the source changes listed under Files**

- The `EmptyResponsePlaceholder` renders a `Placeholder` from `@wordpress/components`, using the block's existing icon and an explanation such as "No portfolio items yet. Add some under Portfolio." (one string per block, text-domained like the existing strings).
- Keep `useBlockProps` on the wrapper.

- [ ] **Step 4: Rebuild and check the output**

Run: `pnpm install && pnpm build`. Then confirm:
- `ls examples/basic-theme/dist/blocks/hero` lists `block.json index.js index.asset.php render.php style.css`;
- `examples/basic-theme/dist/blocks/hero/block.json` has `"editorScript": "file:./index.js"`;
- `inc/blocks-generated.php` is the data file in all six themes.

- [ ] **Step 5: Run the test and the review and confirm they pass**

Run: `pnpm --filter @stratawp/cli exec vitest run src/blocks-consistency.test.ts && pnpm review`
Expected: PASS, and 0 errors, 0 warnings for every theme.

- [ ] **Step 6: Commit.** Stage by path: the files listed above for all six themes, the regenerated `inc/blocks-generated.php` files, the two advanced and two store `package.json` files, `pnpm-lock.yaml` and the new test.

```bash
git commit -m "fix(themes): register custom blocks, preview query blocks and keep RichText formatting"
```

### Task 6: Block generator and minimal template

**Files:**
- Modify: `packages/cli/src/generators/block.ts`, `packages/cli/src/generators/block.test.ts`
- Modify: `packages/cli/src/create.ts` (minimal `functions.php`)
- Test: `packages/cli/src/__tests__/minimal-template.test.ts` (new)

**Interfaces:**
- Produces:
  - The generator emits `src/blocks/<slug>/index.tsx` (registers `edit` and `save: () => null`), plus `edit.tsx`, `render.php`, `style.css` and `block.json`, where `editorScript` is `file:./index.tsx`.
  - `export function buildMinimalFunctionsPhp(slug: string): string` in `create.ts`. This is the existing inline string, moved verbatim and extended.

- [ ] **Step 1: Write the failing tests**

In `block.test.ts`, update the file-set test to include `index.tsx`, and add:
- `it('index.tsx registers the block dynamically')`: contains `registerBlockType(metadata.name` and `save: () => null`.
- `it('block.json editorScript is the index entry')`: equals `'file:./index.tsx'`.
- `it('framework classes go through get_block_wrapper_attributes, never a second class attribute')`: for `tailwind`, `render.php` contains `get_block_wrapper_attributes( array( 'class' => 'p-4 bg-gray-100 rounded-lg' ) )` and does not match `/attributes; \?>\s+class=/`.

In `minimal-template.test.ts`:
- `it('minimal functions.php registers generated blocks from dist inside init')`: `buildMinimalFunctionsPhp('my-theme')` contains `add_action( 'init'`, `/inc/blocks-generated.php` and `/dist/blocks/`, plus a `file_exists` guard.

- [ ] **Step 2: Run the tests and confirm they fail.** Run: `pnpm --filter @stratawp/cli exec vitest run src/generators/block.test.ts src/__tests__/minimal-template.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**

In the minimal `functions.php`, inside an `init` callback: `$blocks = require get_template_directory() . '/inc/blocks-generated.php'`, guarded by `file_exists`. If the result is an array, register each `dist/blocks/<name>` whose `block.json` exists.

- [ ] **Step 4: Run the CLI tests and confirm they pass.** Run: `pnpm --filter @stratawp/cli test`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/cli/src/generators/block.ts packages/cli/src/generators/block.test.ts packages/cli/src/create.ts packages/cli/src/__tests__/minimal-template.test.ts
git commit -m "feat(cli): scaffold blocks that register and build, and register blocks in the minimal template"
```

### Task 7: Verify on WordPress, changesets, docs

**Files:**
- Create: `.changeset/blocks-compile-dist.md` (`@stratawp/vite-plugin`: minor; `@stratawp/cli`: minor)
- Modify: `CLAUDE.md` ("Vite Plugin Architecture" → "Block auto-registration", and "Block compilation"), plus `.ai/skills/gutenberg-blocks/SKILL.md`, describing the `dist/blocks` layout, the data-file `blocks-generated.php` and that `editor.ts` now loads in the editor
- Modify: `.ai/PROJECT_RULES.md` (a dated decision entry: in-house `@wordpress/*` externals mapping, blocks compiled as IIFE into `dist/blocks`, data-file registration)

- [ ] **Step 1: Check registration on wp-env**

Run:

```bash
pnpm exec wp-env start
pnpm exec wp-env run cli wp theme activate basic-theme
pnpm exec wp-env run cli wp eval 'echo implode( ",", array_filter( array_keys( WP_Block_Type_Registry::get_instance()->get_all_registered() ), fn( $n ) => str_starts_with( $n, "strata-basic/" ) ) );'
```

Expected: `strata-basic/feature-card,strata-basic/hero`. Repeat for `advanced-theme` (4 blocks) and `store-theme` (4 blocks).

- [ ] **Step 2: Check the editor scripts are served**

Run: `pnpm exec wp-env run cli wp eval 'echo wp_scripts()->registered["strata-basic-hero-editor-script"]->src ?? "missing";'`
Expected: a URL ending in `/dist/blocks/hero/index.js`.

- [ ] **Step 3: Run the full gate**

Run: `pnpm ai:check`, then in `packages/core`: `composer test && composer phpcs && composer phpstan`.
Expected: all pass, and review reports 0 errors and 0 warnings for every theme.

- [ ] **Step 4: Commit**

```bash
git add .changeset/blocks-compile-dist.md CLAUDE.md .ai/skills/gutenberg-blocks/SKILL.md .ai/PROJECT_RULES.md
git commit -m "docs: describe compiled block output and editor script loading"
```
