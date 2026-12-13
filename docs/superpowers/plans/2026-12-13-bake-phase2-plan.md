# Bake Phase 2 (`bake` for Templates and Parts) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `stratawp bake <environment>` applies the bake plan for templates and parts. For each item it either writes the site's version into the theme file (made portable), marks the database copy to be cleared, or skips the item. It registers new templates and parts in `theme.json` and records everything in the `.stratawp-bake.json` manifest. All of this happens without ever writing to the site, and without leaving the theme half-written.

**Architecture:** Pure, tested modules in `packages/cli/src/bake/` do the decision work:

- the block attribute serializer and the transforms;
- the `theme.json` registration helpers;
- manifest updates;
- deciding resolutions;
- preparing the write set.

Two small I/O modules do the rest: staged writing with rollback, and the uncommitted-change check. The `bake` command wires them together after the existing `buildPlan`. The CI job then bakes the seeded wp-env site and checks the result.

**Tech Stack:** TypeScript (ESM), Vitest, commander, prompts (already a CLI dependency), execa (git), node `fs/promises`, `@stratawp/theme-review`, GitHub Actions with wp-env.

**Spec:** `docs/superpowers/specs/2026-12-13-bake-design.md`: phase 2, plus the sections "Items bake handles" (templates, custom templates, parts, plugin templates, menus), "Commands", "Deciding which side changed", "Site-specific references", "Writing safely" and "Calls made in this doc".

**Branch:** `feat/bake-apply`, cut from `docs/bake-phase2-plan`, which holds this plan on top of `main`. Jon wants one PR for the phase, carrying the plan and the code, opened after the last task and the final review.

## Global Constraints

- WordPress floor 6.7 and PHP 8.1. Baked files must be valid blocks on 6.7 and the latest release.
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs. Leave the maintainer's uncommitted `.prettierignore` change alone.
- **Bake never writes to any site.** Clearing database copies is phase 4. This phase only records them in the manifest's `pendingClear`.
- **Global Styles and fonts are phase 3.** `bake` ignores the `styles` item and says so once ("Global Styles and fonts arrive in a later bake phase"). `--only styles` and `--only fonts` are rejected with that message.
- **Never silently overwrite the newer side.** Only manifest-based bake or clear items with a single changed side are "safe". Suggestions always need a yes, unless `--accept-suggested` is given. Conflicts always need a decision.
- **A failed bake leaves the theme files exactly as they were.** The manifest is written last.
- Bake refuses to write when any target file has uncommitted git changes, unless `--force` is given.
- Baked files follow the block pattern rules: native blocks, no bare HTML comments between blocks. Block attribute JSON is serialized the way WordPress serializes it.
- `pnpm ai:check` and `pnpm contracts:check` pass. `pnpm review` stays at 0 errors and 0 warnings on all six themes.
- Fixtures use invented domains (`example.com`) and invented IDs only. Never connect to a remote site. Real-site runs are `--dry-run` only, on Jon's local site (Task 9).
- No mention of external projects or competitors in code, comments, docs, commits or branch names.

## Review Focus

1. **A menu reference to a `wp_navigation` post the site doesn't have** (deleted menu): the `ref` stays, the item gets an open `menu` flag ("menu 12 not found on the site"), and it never becomes an empty menu. *Task 1.*
2. **A write that fails part-way** (disk full, permission error on the third file): every theme file is restored, new files are removed, no `.stratawp-bake-staging/` is left, and no manifest is written. *Task 4.*
3. **A target file with uncommitted changes:** bake writes nothing, and the error lists the files and mentions `--force`. *Task 4 (check) and Task 7 (command).*
4. **A remote slug that would escape the theme folder** (`../functions`, `a/b`, an empty slug): the item is refused, and nothing is written outside `templates/` or `parts/`. *Task 4 (path check) and Task 5 (prepare).*
5. **Running bake twice in a row:** the second plan reports every baked or cleared template and part in step, and the second bake writes nothing. *Task 5 (unit) and Task 8 (CI).*

---

### Task 1: Block attribute serializer and portability transforms

**Files:**
- Create: `packages/cli/src/bake/serialize.ts`, `packages/cli/src/bake/transforms.ts`
- Test: `packages/cli/src/bake/__tests__/{serialize,transforms}.test.ts`

**Interfaces:**
- Consumes: `Reference`, `scanReferences` (`references.ts`); `normalise`, `sha256` (`hash.ts`).
- Produces:

  ```ts
  // serialize.ts: matches WordPress serialize_block_attributes()
  serializeBlockAttributes(attrs: Record<string, unknown>): string

  // transforms.ts
  export interface TransformContext {
    homeUrl: string
    navigation: Map<number, { content: string }>
  }
  export interface TransformResult {
    content: string
    inlinedMenus: number[] // menu post ids whose links were written inline
    flags: Reference[] // references still site-specific after the transforms (fixable: false), plus missing menus
  }
  makePortable(content: string, ctx: TransformContext): TransformResult
  ```

- `serializeBlockAttributes` is JSON with unescaped slashes and unicode, then WordPress's replacements: `--` → `--`, `<` → `<`, `>` → `>`, `&` → `&`, and `\"` → `"`.
- **`makePortable`:**
  - **Menus.**
    - A `wp:navigation` block with a numeric `ref` whose post exists becomes `<!-- wp:navigation {attrs without ref} -->`, the menu post's content, then `<!-- /wp:navigation -->`. This replaces a self-closing block or any existing inner blocks.
    - Inside the inlined content, `id` is removed from `navigation-link` and `navigation-submenu` attributes.
    - Own-site URLs become root-relative.
    - A ref whose post is missing stays unchanged and adds a flag: `{ kind: 'menu', fixable: false, detail: 'menu <id> not found on the site' }`.
  - **Template-part attribute:** `wp:template-part` blocks lose their `theme` attribute.
  - **Own-site URLs** (not under uploads) become root-relative, in markup and in attribute strings. Use the same own-site and boundary rules as `references.ts`, sharing its helper.
  - **Uploads URLs on the site's own domain stay absolute.** They remain flags, so the flag still points at something real.
  - **Re-serialization:** only blocks whose attributes changed are re-serialized. All other text stays byte for byte.
  - **Flags:** `flags` is `scanReferences(result.content, homeUrl)` filtered to `fixable === false`, plus missing-menu flags.

- [ ] **Step 1: Write the failing tests.**
  - **serialize:** `serializeBlockAttributes({ a: '<x>--&"y"' })` returns `'{"a":"\\u003cx\\u003e\\u002d\\u002d\\u0026\\u0022y\\u0022"}'`, and `serializeBlockAttributes({ url: 'https://example.com/a/' })` returns `'{"url":"https://example.com/a/"}'`.
  - **transforms:**
    - `<!-- wp:navigation {"ref":6,"overlayMenu":"mobile"} /-->` plus a menu post holding two `navigation-link` blocks (with `id`s and `https://example.com/about/` URLs) becomes a navigation block with `{"overlayMenu":"mobile"}`, both links inside, no `id`, `url` `/about/`, and `inlinedMenus` `[6]`.
    - A missing menu `ref:12` is unchanged, with one `menu` flag "menu 12 not found on the site".
    - `{"slug":"header","theme":"demo","tagName":"header"}` becomes `{"slug":"header","tagName":"header"}`.
    - `<a href="https://example.com/contact/">` becomes `<a href="/contact/">`. `<img src="https://example.com/wp-content/uploads/a.jpg">` stays absolute and appears in `flags`.
    - Content with nothing to change is returned identical (`===`).
    - A `"ref":6` that appears inside paragraph text, not in a block comment, is untouched.
- [ ] **Step 2: Run.** `pnpm --filter @stratawp/cli exec vitest run src/bake/__tests__/serialize.test.ts src/bake/__tests__/transforms.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, reusing `references.ts`'s block-comment regex and own-URL helper (export them if needed).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): make Site Editor markup portable for bake`

### Task 2: `theme.json` registration helpers

**Files:**
- Create: `packages/cli/src/utils/theme-json-edit.ts`
- Modify: `packages/cli/src/generators/part.ts` (use the shared helper; behaviour unchanged)
- Create: `packages/cli/src/bake/registration.ts`
- Test: `packages/cli/src/utils/__tests__/theme-json-edit.test.ts`, `packages/cli/src/bake/__tests__/registration.test.ts`; the existing `generators/part.test.ts` stays green unchanged.

**Interfaces:**
- Produces:
  - `setTopLevelValue(themeJson: string, key: string, value: unknown): string`, moved out of `registerTemplatePart`. It rewrites only that key's value in the file's indentation, or appends the key, and throws `Error` on non-object JSON.
  - `registerTemplatePart(themeJson, entry)` keeps its signature and output exactly.
  - `registerCustomTemplate(themeJson: string, entry: { name: string; title: string }): string` adds the entry to `customTemplates`, or replaces the entry with the same `name`. No `postTypes` key is written, so WordPress's default (`page`) applies.
  - In `bake/registration.ts`:
    - `isHierarchySlug(slug: string): boolean` is true for `index`, `home`, `front-page`, `singular`, `single`, `page`, `archive`, `author`, `category`, `tag`, `taxonomy`, `date`, `search`, `404`, `attachment`, `privacy-policy`, `embed`, and any slug starting with one of `single-`, `page-`, `archive-`, `author-`, `category-`, `tag-`, `taxonomy-`.
    - `partArea(area: string | null): PartArea` maps `header` and `footer` through and everything else to `uncategorized`.

- [ ] **Step 1: Write the failing tests.**
  - **`setTopLevelValue`:**
    - replacing `customTemplates` in a fixture with 4-space indent keeps every other line byte-identical;
    - adding the key to a file without it appends it;
    - `'[]'` throws.
  - **`registerCustomTemplate`:** adding `{name:'landing',title:'Landing'}` gives `customTemplates` `[{"name":"landing","title":"Landing"}]`, and re-adding it with title `'Landing page'` replaces it in place.
  - **`isHierarchySlug`:** true for `single-product`, `page-about`, `404` and `taxonomy-product_cat`; false for `landing` and `blank`.
  - **`partArea`:** `'sidebar'` and `null` give `'uncategorized'`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Move the parser logic out of `part.ts` without changing its output.
- [ ] **Step 4: Run** these tests and `src/generators/part.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): shared theme.json editing and custom template registration`

### Task 3: Manifest updates and writing

**Files:**
- Modify: `packages/cli/src/bake/manifest.ts`
- Test: `packages/cli/src/bake/__tests__/manifest.test.ts`

**Interfaces:**
- Produces:

  ```ts
  emptyManifest(): BakeManifest
  recordItem(m: BakeManifest, env: string, key: string, item: ManifestItem): BakeManifest
  queueClear(m: BakeManifest, env: string, key: string, dbHash: string): BakeManifest // replaces an existing entry for the key
  recordMenu(m: BakeManifest, env: string, menuId: number, hash: string, file: string): BakeManifest // adds file to inlinedInto without duplicates
  setOpenFlags(m: BakeManifest, env: string, key: string, flags: Array<{ kind: string; line: number }>): BakeManifest // replaces that key's flags
  serializeManifest(m: BakeManifest): string // keys sorted recursively, 2-space indent, trailing newline
  ```

  - Every function returns a new object and never mutates its input.
  - A missing environment is created with empty `items`, `menus`, `pendingClear` and `openFlags`.
- [ ] **Step 1: Write the failing tests.**
  - The output of `serializeManifest(recordItem(emptyManifest(), 'production', 'template:page', {...}))` round-trips through `readManifest` (written to a temp dir).
  - `queueClear` twice for the same key leaves one entry with the latest hash.
  - `recordMenu` twice with the same file leaves one `inlinedInto` entry.
  - `setOpenFlags` with `[]` removes that key's flags.
  - The input object is unchanged (deep-equal to a copy taken before).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): update and write the bake manifest`

### Task 4: Safe writing: theme paths, uncommitted check, staged writes with rollback

**Files:**
- Create: `packages/cli/src/bake/write.ts`
- Test: `packages/cli/src/bake/__tests__/write.test.ts`

**Interfaces:**
- Produces:

  ```ts
  STAGING_DIR = '.stratawp-bake-staging'
  themeFilePath(kind: 'template' | 'part', slug: string): string
  // 'templates/<slug>.html' | 'parts/<slug>.html'; throws BakeError unless slug matches /^[A-Za-z0-9][A-Za-z0-9_-]*$/
  uncommittedFiles(themeDir: string, relPaths: string[]): Promise<string[]>
  // git status --porcelain -- <paths>; the listed paths with changes; [] when the folder is not in git
  export interface FileWrite { relPath: string; content: string }
  export interface FsOps { rename: typeof fs.rename } // test seam for failure injection
  applyWrites(themeDir: string, writes: FileWrite[], fsOps?: FsOps): Promise<void>
  ```

  **The `applyWrites` algorithm:**
  1. Resolve every target and refuse any that falls outside `themeDir` (BakeError).
  2. Write every new version to `<themeDir>/.stratawp-bake-staging/new/<relPath>`.
  3. Copy every existing target to `<themeDir>/.stratawp-bake-staging/backup/<relPath>`.
  4. Rename the staged files into place, in the given order. The caller puts the manifest last.
  5. On any error:
     - restore every target already replaced from its backup;
     - delete targets that didn't exist before;
     - rethrow a BakeError saying the theme was left unchanged.
  6. Always remove the staging folder in `finally`.

- [ ] **Step 1: Write the failing tests.**
  - `themeFilePath('part','sidebar')` is `'parts/sidebar.html'`. `'../functions'`, `'a/b'` and `''` throw BakeError.
  - `uncommittedFiles` in a temp git repo lists a modified file and an untracked target path. Outside git it returns `[]`.
  - `applyWrites` with three writes (one existing file changed, two new files) writes all three, and no staging folder remains.
  - With an `fsOps.rename` that fails on the third call:
    - the two earlier targets are back to their original bytes or absent;
    - no staging folder remains;
    - a BakeError matching `/left unchanged/` is thrown.
  - A write with `relPath` `'../outside.html'` throws before anything is written.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use `fs.mkdir({ recursive: true })` and `fs.copyFile`. Git calls run through execa with `shell: false`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): staged bake writes with rollback`

### Task 5: Prepare the bake (pure): from plan and decisions to writes and manifest

**Files:**
- Create: `packages/cli/src/bake/prepare.ts`
- Test: `packages/cli/src/bake/__tests__/prepare.test.ts` (reuse `__tests__/fixtures/snapshot.ts` and extend it)

**Interfaces:**
- Consumes: Tasks 1-4, `BakePlan`/`PlanItem` (`plan.ts`), `SiteSnapshot` (`reader.ts`), `normalise`/`sha256`.
- Produces:

  ```ts
  export type Resolution = 'bake' | 'clear' | 'skip'
  export interface BakeInput {
    plan: BakePlan
    snapshot: SiteSnapshot
    themeJson: string // current theme.json text
    files: Map<string, string | null> // relPath → current file content (null = no file)
    manifest: BakeManifest | null
    decisions: Map<string, Resolution> // item key → resolution; items with no decision are untouched
    now: string // ISO timestamp for bakedAt
  }
  export interface BakeOutput {
    writes: FileWrite[] // theme files, then theme.json (if changed), then the manifest last
    manifest: BakeManifest
    summary: Array<{ key: string; resolution: Resolution; file: string; inlinedMenus: number[]; flags: Reference[]; registered?: 'customTemplates' | 'templateParts' }>
    refused: Array<{ key: string; reason: string }> // e.g. unsafe slug
  }
  prepareBake(input: BakeInput): BakeOutput
  ```

  **Rules:**
  - Only `template` and `part` items are handled. A decision for `styles` is ignored and reported once.
  - **bake:**
    - write `makePortable(dbContent).content` to `themeFilePath(kind, slug)`;
    - record `{ dbHash: sha256(normalise(rawDbContent)), fileHash: sha256(normalise(writtenContent)), bakedAt: now, resolution: 'bake' }`;
    - `queueClear(key, dbHash)`;
    - `recordMenu` for each inlined menu, with `sha256(normalise(menuPost.content))`;
    - `setOpenFlags(key, flags)`.
  - **New files:**
    - a new part (no file before) is registered with `registerTemplatePart({ name: slug, title, area: partArea(area) })`;
    - a new template that isn't from a plugin and isn't `isHierarchySlug` is registered with `registerCustomTemplate({ name: slug, title })`;
    - plugin and hierarchy templates are written without registration.
  - **clear:** no theme file write. Record `{ dbHash: raw db hash, fileHash: hash of the current file, bakedAt: now, resolution: 'clear' }` and `queueClear`.
  - **skip:** record `{ dbHash, fileHash: current file hash or null, bakedAt: now, resolution: 'skip' }`.
  - **Unsafe slug** (`themeFilePath` throws): no write and no manifest entry; listed in `refused`.
  - **Manifest:** it is always the last entry in `writes`, unless no decisions were made, in which case `writes` is empty.

- [ ] **Step 1: Write the failing tests** with a fixture shaped like jonimms.com: page bake, archive and single clear, and a sidebar part bake (new). Add a header part with menu 6 and a `landing` custom template, both invented. Assert:
  - The writes are `templates/page.html` (no `"theme":` attribute), `parts/sidebar.html` and `parts/header.html` (menu inlined), `templates/landing.html`, then `theme.json` with the sidebar in `templateParts` (area `uncategorized`) and landing in `customTemplates`, then `.stratawp-bake.json` last.
  - Archive and single produce no file writes but have manifest entries with `resolution: 'clear'`.
  - `pendingClear` holds page, archive, single, sidebar, header and landing.
  - `menus['6'].inlinedInto` is `['parts/header.html']`.
  - The sidebar's uploads flag is in `openFlags`.
  - A plugin template `single-product` with `plugin: 'woocommerce'` is written, with no `customTemplates` entry.
  - A slug `'../evil'` lands in `refused` and nothing is written for it.
  - **Run twice (Review Focus 5):** feed the produced manifest and the written files back into `buildPlan` with the same snapshot. Every baked or cleared template and part classifies `in-step`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): prepare bake writes, registrations and manifest`

### Task 6: Deciding resolutions (prompts, flags, non-interactive rules)

**Files:**
- Create: `packages/cli/src/bake/decide.ts`
- Test: `packages/cli/src/bake/__tests__/decide.test.ts`

**Interfaces:**
- Produces:

  ```ts
  export type Ask =
    | { kind: 'confirm'; item: PlanItem; message: string } // → boolean
    | { kind: 'conflict'; item: PlanItem; message: string } // → 'bake' | 'clear' | 'skip' | 'show'
  export type Asker = (q: Ask) => Promise<boolean | 'bake' | 'clear' | 'skip' | 'show'>
  decideResolutions(plan: BakePlan, opts: {
    yesToSafe: boolean
    acceptSuggested: boolean
    interactive: boolean
    showBoth: (item: PlanItem) => Promise<void> // prints database and file versions for 'show'
  }, ask: Asker): Promise<{ decisions: Map<string, Resolution>; unresolved: string[] }>
  ```

  **Rules, for template and part items only:**
  - `in-step` and `skipped` items: no decision.
  - **Manifest-based `bake` or `clear` (safe):**
    - `yesToSafe` applies the action;
    - otherwise ask `confirm`; yes applies the action, no means skip.
  - **Suggestions (`suggested: true`):**
    - `acceptSuggested` applies the action;
    - otherwise ask `confirm` ("<file>: <reason>. Suggested: <action>. Apply?"); no means skip.
  - **Conflicts:**
    - ask `conflict`; `show` calls `showBoth` and asks again;
    - with `interactive: false`, nothing is asked: the item goes to `unresolved` with no decision.
  - **Non-interactive confirms:** with `interactive: false`, a confirm that `yesToSafe` or `acceptSuggested` doesn't cover is not asked; the item is left without a decision and listed in `unresolved`.
- [ ] **Step 1: Write the failing tests** with a scripted `ask`:
  - safe bake with `yesToSafe` asks nothing;
  - safe bake without it asks once, and answering no means skip;
  - a suggestion with `acceptSuggested` asks nothing;
  - a suggestion without it asks;
  - a conflict answered `show` then `clear` calls `showBoth` once and decides `clear`;
  - a non-interactive conflict lands in `unresolved`;
  - a non-interactive suggestion without `acceptSuggested` lands in `unresolved`;
  - `in-step` and `styles` items never ask.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): decide bake resolutions`

### Task 7: The `bake` command, review of written files, docs

**Files:**
- Modify: `packages/cli/src/commands/bake.ts` (add `bakeCommand` beside `bakePlanCommand`), `packages/cli/src/program.ts`, `packages/cli/src/bake/index.ts`
- Modify: `CLAUDE.md` (the bake paragraph), `docs/deployment/getting-started.md` (the bake section)
- Create: `.changeset/bake-apply.md` (`'@stratawp/cli': minor`)
- Test: `packages/cli/src/__tests__/bake-command.test.ts`, `program-options.test.ts`

**Interfaces:**
- Consumes: everything above, plus `reviewTheme` from `@stratawp/theme-review`.
- Produces:

  ```ts
  bakeCommand(
    environment: string,
    options: { only?: string; dryRun?: boolean; yesToSafe?: boolean; acceptSuggested?: boolean; force?: boolean; theme?: string },
    deps?: { readSite?; committedAt?; inGit?; ask?: Asker; interactive?: boolean; cwd?: string; now?: () => string }
  ): Promise<void>
  ```

  The program registers `bake <environment>` with `--only`, `--dry-run`, `--yes-to-safe`, `--accept-suggested`, `--force` and `--theme`, wrapped as `.action((env, opts) => bakeCommand(env, opts))`.

  **The flow:**
  1. `assertThemeDir`, then `readManifest`, then `loadBakeEnvironment`, then `readSite`, then `buildPlan`.
  2. Print the plan text.
  3. `decideResolutions`. `interactive` defaults to `process.stdin.isTTY && process.stdout.isTTY`. The default asker uses `prompts`. `showBoth` prints "database version" and "file version" with headers, with no new dependency.
  4. Read the current files and `theme.json`, then `prepareBake`.
  5. Unless `--force`, `uncommittedFiles` over the write targets except the manifest. If any are listed, raise a BakeError listing them and mentioning `--force`.
  6. **`--dry-run`:** print the writes (each path, and whether it is new or changed), the registrations, the queued clears and the flags, then stop.
  7. Otherwise `applyWrites`, then run `reviewTheme(cwd)` and print only the findings whose file is one of the written paths.
  8. Print a summary: baked N, cleared N (queued for the next deploy), skipped N, refused N, unresolved N.
  9. **Exit code:** 1 when any item is unresolved, refused, or a BakeError is raised; otherwise 0.
  10. `--only` accepts `templates` and `parts`. `styles` and `fonts` print "Global Styles and fonts arrive in a later bake phase" (exit 1).

- [ ] **Step 1: Write the failing tests**, using a temp theme dir in a temp git repo, a stub `readSite` with the Task 5 fixture, and a scripted `ask`:
  - `--accept-suggested --yes-to-safe` writes the files and the manifest, and exits 0.
  - `--dry-run` writes nothing (the theme dir's file list and contents are unchanged) and prints `templates/page.html`.
  - An uncommitted change to `templates/page.html` makes it fail with `/uncommitted.*--force/` and write nothing. `--force` then succeeds.
  - A non-interactive run with a conflict leaves it unresolved and sets exitCode 1, while still applying the other decided items.
  - `--only styles` prints `/later bake phase/`.
  - `program-options.test.ts`: `bake` is registered with its six options, and they reach the action.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Update the docs with a short addition: what `bake` does, the flags, that it never writes to the site, and that clears happen at deploy in a later phase.
- [ ] **Step 4: Run** the CLI suite, `pnpm typecheck`, prettier and eslint. Then build, and check that `node packages/cli/dist/index.js bake --help` lists the options. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): stratawp bake`

### Task 8: CI: bake the seeded site and check the result

**Files:**
- Modify: `.github/workflows/bake.yml`
- Create: `e2e/bake/assert-bake.mjs`

**After the existing plan step and fingerprint check, the workflow:**
1. Runs `node ../../packages/cli/dist/index.js bake ci --accept-suggested --yes-to-safe --force` from `examples/basic-theme`, writing output to `bake.log`.
2. Takes the site fingerprint again, as `baked.txt`, with the same command and `set -euo pipefail`.
3. Runs `bake:plan ci --json > plan2.json`.
4. Runs `node e2e/bake/assert-bake.mjs examples/basic-theme examples/basic-theme/plan2.json seeded.txt baked.txt`.
5. Runs the theme review on `examples/basic-theme`: 0 errors and 0 warnings.

**`assert-bake.mjs` checks:**
- the fingerprint is unchanged: bake wrote nothing to the site;
- `templates/index.html` now holds the seeded database copy, made portable;
- `templates/landing.html` exists, and `theme.json` `customTemplates` has `landing`;
- `parts/header.html` has the menu links inline and no `"ref":`;
- `.stratawp-bake.json` has entries for `template:index`, `template:landing` and `part:header`, and `pendingClear` lists them;
- in `plan2.json`, every template and part item is `in-step`, and `driftCount === 1`: only `styles` remains, because Global Styles are phase 3.

- [ ] **Step 1: Write the script and the workflow steps.** Run `node --check` on the script.
- [ ] **Step 2: Commit.** `ci(bake): bake the seeded site and check files, manifest and review`
- [ ] **Step 3:** The CI proof is the PR's `bake.yml` run (the workflow can't be dispatched from a branch). Fix any failure at its root cause, never by loosening an assertion.

### Task 9: Dry run against Jon's local site, then record

- [ ] **Step 1: Run a dry run.**
  - In `~/Local Sites/jonimms/app/public/wp-content/themes/jonimms-theme`, use a temporary, untracked `.stratawp-deploy.json` with the `local` environment from phase 1.
  - Run the built CLI's `bake local --dry-run --accept-suggested --yes-to-safe`.
  - **Expected:**
    - writes to `templates/page.html` (no theme attribute) and `parts/sidebar.html` (new, registered in `templateParts`, with an uploads flag);
    - clears queued for archive and single;
    - no write to any other file.
  - Delete the temporary file. Write nothing in that repository: dry run only.
- [ ] **Step 2: Record.** Add a one-line "Phase 2 dry run on the local site" note to the spec's phase 2 section, and a dated entry to `.ai/PROJECT_RULES.md` with the phase 2 rulings. Commit: `docs: record the bake phase 2 dry run`.
