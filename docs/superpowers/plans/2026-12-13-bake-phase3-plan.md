# Bake Phase 3 (Global Styles and Fonts) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `stratawp bake` also bakes a site's Global Styles into `theme.json`. It copies the fonts that the theme's templates, parts and baked styles use, either from the Font Library or downloaded from their hosted URL, into `assets/fonts/` with matching `fontFamilies` entries. A second plan is in step, so no remote font request remains, and bake still never writes to the site.

**Architecture:**

- **Reader version 2** adds Font Library fonts and the active style variation's title to the site snapshot.
- **Font bytes** come from one of two places:
  - Site files: a separate read-only `wp eval` returns them as base64, so local, SSH and wp-env share one path.
  - Hosted fonts: the CLI downloads them over HTTPS.
- **Pure modules** do the deciding:
  - `merge-styles.ts` merges the admin's `settings` and `styles` into the text of `theme.json`, or adds `fontFamilies` entries alone.
  - `fonts.ts` decides which fonts the theme needs and where each file goes.
- **Fonts follow the items that use them**, the way inlined menus do. They get no manifest item of their own, and `bake:plan` recomputes what's needed on every run. This keeps the run-twice case stable even after a failed download.
- **The existing `prepareBake`, `decideResolutions` and `bake` command** take on the `styles` item and the font plan.
- **`applyWrites`** learns to write binary content.

**Tech Stack:** TypeScript (ESM), Vitest, WP-CLI `wp eval` (PHP 8.1), node `fetch` and `fs/promises`, GitHub Actions with wp-env.

**Spec:** `docs/superpowers/specs/2026-12-13-bake-design.md`, phase 3. Also: "Items bake handles" (Global Styles, fonts), "Global Styles", "Fonts", "Deciding which side changed", "Writing safely", "Calls made in this doc", and the success criterion "Fonts used by baked styles are copied into the theme, including Google-hosted ones, so the theme makes no remote font requests."

**Branch:** `feat/bake-styles`, cut from `docs/bake-phase3-plan` (this plan on top of `main`). One PR for the phase, carrying the plan and the code, opened after the last task and the final review.

## Global Constraints

- WordPress floor 6.7, PHP 8.1. The reader scripts run on 6.7 and on latest.
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs. Leave the maintainer's uncommitted `.prettierignore` change alone.
- **Bake never writes to any site.** Both `wp eval` calls (the snapshot and the font bytes) only read.
- **Bake never creates `theme.json`.** A styles bake, or a font entry, needs an existing `theme.json` with `"version": 3`. Otherwise the styles item is refused, or the font is flagged, with the reason.
- **`theme.json` edits keep the rest of the file as it is.** Only the `settings` and `styles` top-level values are rewritten, in the file's own indentation and line endings. Existing key order is kept and new keys are appended.
- **No remote URL is ever written into `theme.json` or a template.** Baked fonts are local files referenced as `file:./assets/fonts/<file>`. A font that can't be copied is flagged, and its family is left out of `theme.json`. It is never written with its original URL.
- **Font downloads:**
  - Only `https:` URLs are downloaded, with a 30 s timeout per file.
  - Caps: `FONT_FILE_CAP` 5 MiB per file and `FONT_TOTAL_CAP` 25 MiB per run.
  - Only the extensions `woff2`, `woff`, `ttf` and `otf` are accepted, and the bytes are never run.
  - No cookies or credentials are sent.
- **Font flags never block a bake.** This follows the spec: "Flags never block a bake."
- All earlier bake rules still hold:
  - staged writes with rollback;
  - the uncommitted check, which now also covers font files and `theme.json`;
  - the manifest written last;
  - suggestions need a yes;
  - conflicts need a decision.
- `pnpm ai:check` and `pnpm contracts:check` pass. `pnpm review` stays at 0 errors and 0 warnings on all six themes.
- Fixtures use invented names, domains and bytes only. Tests never touch the network: downloads go through an injected `fetch`.
- No mention of external projects or competitors in code, comments, docs, commits or branch names.

## Review Focus

1. **A palette the admin edited in the Site Editor** (`settings.color.palette.theme`). Expected: `theme.json`'s palette gets the edited colours by slug, in its own order. Custom colours are appended, and a second plan is in step. *Covered in Tasks 2 and 5.*
2. **A font that fails to copy** (missing on the site, over the cap, a download error, an unknown extension). Expected: it is flagged, its family isn't written, and the rest of the bake goes ahead. The next `bake:plan` still lists the font as needed. *Covered in Tasks 1, 3 and 5.*
3. **A `theme.json` with tabs, CRLF line endings or an unusual key order.** Expected: every byte outside the `settings` and `styles` values is unchanged after the bake. *Covered in Task 2.*
4. **Core default presets the admin changed** (`default` origin). Expected: theme.json can't override them, so they're reported, not merged. *Covered in Task 2.*
5. **Families activated in the Font Library but used nowhere,** which appear in the Global Styles record with site URLs. Expected: they're dropped from the merge and listed as unused, so no site URL reaches `theme.json`. *Covered in Tasks 3 and 5.*

---

### Task 1: Reader version 2, site font bytes and downloads

**Files:**
- Modify: `packages/cli/src/bake/reader-script.ts`, `packages/cli/src/bake/reader.ts`
- Create: `packages/cli/src/bake/font-files.ts`
- Test: `packages/cli/src/bake/__tests__/{reader,font-files}.test.ts`

**Interfaces:**
- **Reader version:** `READER_VERSION = 2`. `parseReaderOutput` accepts only version 2, and names the version when it rejects version 1.
- **`SiteSnapshot` gains:**

  ```ts
  styleVariation: string | null // the Global Styles record's post title when it names a variation, else null
  fonts: Array<{
    slug: string
    name: string
    fontFamily: string // CSS font-family value
    faces: Array<{
      fontWeight: string
      fontStyle: string
      src: string // first src as stored
      file: string | null // basename when src is under wp_get_font_dir()['url'], else null
    }>
  }>
  ```

- **Where the reader gets fonts:** published `wp_font_family` posts with their child `wp_font_face` posts (`post_parent`). Each post's settings JSON is in `post_content`. `wp_get_font_dir()` exists from WordPress 6.5.
- **`font-files.ts` produces:**

  ```ts
  export const FONT_FILE_CAP = 5 * 1024 * 1024
  export const FONT_TOTAL_CAP = 25 * 1024 * 1024
  export const FONT_EXTENSIONS = ['woff2', 'woff', 'ttf', 'otf'] as const
  buildFontFilesCode(files: string[]): string
  readSiteFontFiles(env: BakeEnvironment, files: string[], deps?: { exec?: Exec; runRemote?: RunRemote; timeoutMs?: number }): Promise<Map<string, Buffer | Error>>
  downloadFont(url: string, deps?: { fetch?: typeof fetch; timeoutMs?: number }): Promise<Buffer>
  ```

- **The site `wp eval` script:**
  - accepts only basenames matching `/^[A-Za-z0-9._-]+$/`, checked in TypeScript before the code is built;
  - reads files from `wp_get_font_dir()['path']` and refuses any real path outside that folder;
  - prints `{ name: base64 | null }` between its own markers, built from two string parts as in the reader.
- **`readSiteFontFiles` results:** a file that is missing, `null` or over the cap gives an `Error` for that file, not a throw. The whole call throws only when the script itself fails.
- **`downloadFont`:** refuses anything other than `https:`, enforces the cap while streaming, and throws a `BakeError` that names the URL.
- **Ruling:** site font files are read with `wp eval` rather than over SFTP or rsync, which is a departure from the spec's wording. The `local` environment type has no SFTP, and one path behaves the same everywhere. Record this in the spec's phase 3 notes (Task 8).

- [ ] **Step 1: Write the failing tests.**
  - `parseReaderOutput` accepts a version 2 payload with `fonts` and `styleVariation`, and rejects version 1 with `/reader version/`.
  - `buildFontFilesCode(['a.woff2'])` contains `"a.woff2"`. `readSiteFontFiles` with `'../x'` or `'a/b'` throws before anything runs.
  - A stub exec returning the markers around `{"a.woff2":"AAEC","b.woff2":null}` gives a Buffer `[0,1,2]` for `a.woff2` and an `Error` naming `b.woff2`.
  - `downloadFont` with a stub `fetch`:
    - `https://fonts.example.com/x.woff2` returns its bytes;
    - `http://…` throws;
    - a body over `FONT_FILE_CAP` throws;
    - a non-2xx status throws, naming the URL.
- [ ] **Step 2: Run** `pnpm --filter @stratawp/cli test -- bake`. Expected: FAIL.
- [ ] **Step 3: Implement.** Share `reader.ts`'s local and remote exec path and its timeout handling rather than copying them.
- [ ] **Step 4: Run** the bake tests and the CLI suite. Expected: PASS. The PHP is proven in CI (Task 7).
- [ ] **Step 5: Commit** `feat(cli): bake reader version 2 with Font Library fonts and font downloads`.

### Task 2: Merge Global Styles into `theme.json`

**Files:**
- Create: `packages/cli/src/bake/merge-styles.ts`
- Test: `packages/cli/src/bake/__tests__/merge-styles.test.ts`

**Interfaces:**
- **Consumes:** `UserStyles` (`styles.ts`), and `parseThemeJson` and `setTopLevelValue` (`utils/theme-json-edit.ts`).
- **Produces:**

  ```ts
  export interface MergeResult {
    themeJson: string
    reported: Array<{ path: string; reason: string }>
  }
  export interface FontFamilyEntry {
    slug: string
    name: string
    fontFamily: string
    fontFace: Array<{ fontFamily: string; fontWeight: string; fontStyle: string; src: string[] }>
  }
  mergeGlobalStyles(themeJson: string, user: UserStyles): MergeResult
  addFontFamilies(themeJson: string, families: FontFamilyEntry[]): string // upsert by slug into settings.typography.fontFamilies
  ```

**Rules:**
- **Version:** `theme.json` must have `"version": 3`. Anything else throws a `BakeError` with the message "styles bake needs theme.json version 3".
- **`styles`:** deep merge in which the admin's values win. Objects merge recursively, and arrays are replaced whole. Existing key order is kept, and new keys are appended.
- **`settings`:** the same deep merge, except at the preset paths:
  - `color.palette`, `color.gradients`, `color.duotone`;
  - `typography.fontSizes`, `typography.fontFamilies`;
  - `spacing.spacingSizes`, `shadow.presets`;
  - the same paths under `blocks.<name>`.

  At a preset path, the record's origins are handled like this:
  - **`theme`:** merge by `slug` into `theme.json`'s array, or into its `theme` key if it uses origins. A matching slug is replaced in place, and a new slug is appended.
  - **`custom`:** upsert by `slug` the same way.
  - **`default`:** not merged. Add an entry such as `{ path: 'settings.color.palette.default', reason: 'theme.json cannot change WordPress default presets' }` to `reported`.
- **Font sources are not this module's job.** The caller passes `fontFamilies` already rewritten by Task 3.
- **Output:** only `settings` and `styles` are written back, each through `setTopLevelValue`. Every other byte of the file stays the same.

- [ ] **Step 1: Write the failing tests.**
  - The theme origin palette `{slug:'primary',color:'#111'}` replaces `primary` in place, keeping its position.
  - A custom `{slug:'custom-brand',…}` is appended.
  - A default palette lands in `reported`.
  - `styles.color.text` is set, and `styles.elements.link` merges recursively.
  - With tab indentation, CRLF line endings, `$schema` first and the key order `version`, `$schema`, `settings`, `templateParts`, every line outside `settings` and `styles` is byte-identical.
  - Version 2 throws.
  - Round trip: `stylesInStep(user, JSON.parse(result.themeJson))` is `true` for a record with no `custom` or `default` origin.
  - `addFontFamilies` upserts by slug and leaves everything outside `settings` byte-identical.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(cli): merge Global Styles into theme.json`.

### Task 3: The font plan (pure)

**Files:**
- Create: `packages/cli/src/bake/fonts.ts`
- Test: `packages/cli/src/bake/__tests__/fonts.test.ts`

**Interfaces:**
- **Consumes:** `SiteSnapshot['fonts']`, `UserStyles`, and `FontFamilyEntry` (Task 2).
- **Produces:**

  ```ts
  export interface FontCopy {
    relPath: string // 'assets/fonts/<file>'
    from: { site: string } | { url: string } // site basename, or an https URL
  }
  export interface FontPlan {
    families: FontFamilyEntry[] // entries to write, src already 'file:./assets/fonts/<file>'
    copies: FontCopy[] // deduplicated by relPath
    unused: string[] // slugs activated or installed but used nowhere
    flags: Array<{ slug: string; detail: string }>
  }
  fontSlugsIn(text: string): Set<string>
  // var:preset|font-family|<slug>, var(--wp--preset--font-family--<slug>), "fontFamily":"<slug>"
  planFonts(input: {
    snapshotFonts: SiteSnapshot['fonts']
    user: UserStyles | null // the record, when the styles item is decided bake, else null
    usedText: string[] // the theme's template and part files, plus the database content of items decided bake, plus the JSON of `user`
    themeJson: object | null // parsed current theme.json
  }): FontPlan
  dropUnbakedFamilies(user: UserStyles, plan: FontPlan): UserStyles
  // a copy whose fontFamilies (every origin) keep only families in plan.families, with the rewritten entries
  ```

**Rules:**
- **Used fonts:** every slug that `fontSlugsIn` finds in `usedText`.
- **Families to bake:** a used slug becomes a family to bake when either:
  - it's installed in the Font Library (`snapshotFonts`); or
  - it's defined in `user`'s `fontFamilies` with a `fontFace` src that isn't `file:./`.

  A slug that `theme.json` already defines, with only `file:` sources, is skipped. The theme already carries it.
- **Where each face comes from:**
  - The Library's `file` when it's set, giving the site basename as `relPath`.
  - Otherwise, an `https:` src from the Library face or the record's `fontFace`. Its filename is `<slug>-<fontWeight>-<fontStyle>.<ext>`, with the extension from the URL path and spaces turned into `-`.
  - Any other src, or an extension outside `FONT_EXTENSIONS`, flags the family (`detail` names the src), and the family is left out.
- **Filenames:** the `relPath` basename must match `/^[A-Za-z0-9._-]+$/`. Otherwise the family is flagged.
- **Unused fonts:** Library families and the record's `fontFamilies` that aren't used anywhere go into `unused`. Nothing is copied for them, and they're dropped from the merge.

- [ ] **Step 1: Write the failing tests.**
  - `fontSlugsIn` finds `inter`, `heading` and `mono` in the three forms.
  - `planFonts`:
    - `inter` installed with two local faces and used gives two copies, and the family's src is `file:./assets/fonts/inter-400.woff2`.
    - A used family that exists only in the record with `https://fonts.example.com/lora.woff2` gives a `{url}` copy to `assets/fonts/lora-400-normal.woff2`.
    - An installed but unused `mono` goes into `unused`.
    - A face whose src is `data:` or `.eot` is flagged.
    - A slug that `theme.json` already defines with `file:` sources is skipped.
  - `dropUnbakedFamilies` removes the unused `custom` families and rewrites the baked ones.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(cli): plan which fonts a bake copies into the theme`.

### Task 4: Binary writes

**Files:**
- Modify: `packages/cli/src/bake/write.ts`
- Test: `packages/cli/src/bake/__tests__/write.test.ts`

**Interfaces:**
- Produces: `FileWrite.content: string | Buffer`. `applyWrites` writes Buffers as raw bytes and strings as UTF-8, with every staging, backup and rollback rule unchanged. `themeFilePath` stays as it is. Font targets under `assets/fonts/` go through the same containment and symlink checks.
- [ ] **Step 1: Write the failing tests.**
  - A Buffer with bytes `[0,255,10,13]` is written byte-identical.
  - A rollback after a failed rename restores a pre-existing font file byte-identical.
  - A symlinked `assets/fonts/` folder is refused.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): bake writes binary font files safely`

### Task 5: Styles and fonts in decide, prepare and plan

**Files:**
- Modify: `packages/cli/src/bake/decide.ts`, `packages/cli/src/bake/prepare.ts`, `packages/cli/src/bake/plan.ts`, `packages/cli/src/bake/format.ts`, `packages/cli/src/bake/types.ts`
- Create: `packages/cli/src/bake/font-needs.ts` (`fontNeeds`, below)
- Test: the matching `__tests__` files

**Interfaces:**
- **Consumes:** Tasks 1 to 4.
- **`decideResolutions`** now decides the `styles` item by the same rules as templates and parts (safe, suggested, conflict). `clear` is offered for it too, meaning the file wins.
- **`fontNeeds`:**

  ```ts
  fontNeeds(input: {
    plan: BakePlan
    snapshot: SiteSnapshot
    decisions: Map<string, Resolution>
    files: Record<string, string | null>
    themeJson: string | null
  }): FontPlan
  ```

  It builds `usedText` and `user` the way Task 3 describes, then calls `planFonts`. The command (Task 6) calls it before fetching any bytes.
- **`BakeInput` gains** `fonts: { plan: FontPlan; bytes: Map<string, Buffer | Error> }`, keyed by `relPath`.
- **`prepareBake`, the styles item decided `bake`:**
  - With a `null` `themeJson`, the styles item is refused with "bake never creates theme.json".
  - Otherwise: `user = userStyles(globalStyles.content)`, then `user2 = dropUnbakedFamilies(user, fonts.plan)`, then `mergeGlobalStyles(themeJson, user2)`.
  - Record `{ dbHash: stylesDbHash(user), fileHash: stylesFileHash(JSON.parse(merged.themeJson)), resolution: 'bake' }`, then call `queueClear('styles', dbHash)`.
- **`prepareBake`, the styles item decided `clear` or `skip`:** the same as for parts.
- **`prepareBake`, fonts (whatever the styles item's decision):**
  - Each copy whose bytes are a Buffer becomes a binary write.
  - A copy with an `Error` flags its family (`kind: 'font'`), and that family is removed from what is written.
  - If the styles item wasn't baked, the remaining `families` are written through `addFontFamilies`. With a `null` `themeJson`, each is flagged instead: "add this fontFamilies entry to theme.json".
- **Write order:** fonts, then templates and parts, then `theme.json`, then the manifest.
- **The summary gains:** `fonts` (copied relPaths), `fontFlags`, `unusedFonts`, `reported` (from the merge) and `styleVariation`.
- **`BakePlan` gains** `fonts: { needed: string[]; unused: string[] }`, computed in `buildPlan` with `planFonts` (with `user` set when the styles item is `bake`).
  - It isn't counted in `driftCount`.
  - `formatPlanText` prints `Fonts to copy:` and `Unused installed fonts:` when they're non-empty.
  - It prints `style variation "<title>" was active` when `snapshot.styleVariation` is set.
- **`ItemKind` and `OnlyKind`** are unchanged.

- [ ] **Step 1: Write the failing tests.**
  - decide: a safe styles item with `yesToSafe` is decided; a suggested one asks.
  - prepare, with a fixture where the admin changed `primary`, added `custom-brand`, set `styles.typography.fontFamily` to `inter` (two local faces) and activated an unused `mono`:
    - it writes `assets/fonts/inter-400.woff2` and `inter-700.woff2` byte-identical;
    - `theme.json` gets the merged palette and an `inter` family with `file:./` sources, and no `mono` and no `http` anywhere;
    - the manifest gets the `styles` entry and its pendingClear.
  - prepare, a font failure: the bytes for `inter-700.woff2` are an `Error`. The styles item still bakes, `inter` is absent from `theme.json` and flagged, and no font file is written for it.
  - prepare, fonts without styles: no styles item, and a baked template uses an installed `lora`. The result is `lora` copied plus an `addFontFamilies` entry. With `themeJson` `null`, `lora` is flagged and still copied.
  - Run twice: feed the outputs back through the real `buildPlan`. The styles item is `in-step`, `fonts.needed` is empty, and `driftCount` is 0 for styles.
  - plan and format: `styleVariation: 'Midnight'` prints `style variation "Midnight" was active`, and a needed font prints under `Fonts to copy:`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the bake tests and the CLI suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(cli): bake Global Styles and the fonts the theme uses`.

### Task 6: Command wiring, docs and changeset

**Files:**
- Modify: `packages/cli/src/commands/bake.ts`, `packages/mcp/src/tools.ts` (the `bake_plan` output schema: `fonts`, and `styleVariation` if it's exposed), `packages/mcp/contracts/tools.snapshot.json`
- Modify: `CLAUDE.md`, `docs/deployment/getting-started.md`
- Create: `.changeset/bake-styles.md` (`'@stratawp/cli': minor`)
- Test: `packages/cli/src/__tests__/bake-command.test.ts`

**Behaviour:**
- **Fetching fonts.** After the decisions, the command:
  1. calls `fontNeeds`;
  2. fetches the site copies with one `readSiteFontFiles` call and the URL copies with `downloadFont`, sequentially, stopping when `FONT_TOTAL_CAP` is reached (later copies get an `Error`);
  3. passes `fonts` to `prepareBake`, with `bytes` re-keyed from the site basename or URL to each copy's `relPath`.
- **`--dry-run`** fetches nothing. It lists each font copy and its source (site file or URL), the `theme.json` top-level keys touched, the reported items and the unused fonts.
- **`--only`:**
  - `--only styles` is now valid.
  - `--only fonts` exits 1 with "fonts are baked with the styles, templates and parts that use them".
  - The "later bake phase" message and the styles skip note are removed.
- **Uncommitted check:** it covers the font targets and `theme.json`.
- **Output after a bake:** the summary prints copied fonts, font flags (they don't change the exit code), unused fonts, reported default presets and the style variation.
- **Docs.** `CLAUDE.md` and getting-started describe styles and font baking:
  - the version 3 requirement, and that bake never creates `theme.json`;
  - local font files only, with hosted fonts downloaded;
  - flags for fonts that can't be copied;
  - the default-preset report;
  - that `--only fonts` isn't a separate step.
- **MCP:** after rebuilding the CLI and the MCP package, run `pnpm contracts:check` to regenerate the snapshot.

- [ ] **Step 1: Write the failing tests.** Use a stub `readSite` (styles plus a Library font), a stub site-font reader and a stub `fetch`.
  - `bake --accept-suggested --yes-to-safe` writes the font file, `theme.json` and the manifest. A second run, after committing, writes nothing.
  - `--dry-run` writes nothing, fetches nothing and prints `assets/fonts/inter-400.woff2`.
  - A download failure still bakes everything else, prints the flag and exits 0 when nothing else is unresolved.
  - `--only fonts` prints its message and exits 1.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, including the docs and the changeset.
- [ ] **Step 4: Run** the CLI and MCP suites, `pnpm typecheck`, prettier, eslint, the build, `pnpm contracts:check` and `pnpm review`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(cli): stratawp bake handles Global Styles and fonts`.

### Task 7: CI: bake styles and a font on WordPress 6.7 and latest

**Files:**
- Modify: `e2e/bake/seed.php`, `e2e/bake/seed-content.json`, `e2e/bake/assert-bake.mjs`, `e2e/bake/assert-plan.mjs` (only if its expectations change), `.github/workflows/bake.yml` (only if needed)

**Seed changes:**
- **Global Styles:** the seeded record also changes the theme origin colour of one existing basic-theme palette slug, read from the theme's `theme.json` at seed time. It adds a custom colour `bake-test` (`#123456`) and sets `styles.typography.fontFamily` to `var:preset|font-family|bake-test-font`. The record's `settings.typography.fontFamilies.custom` holds `bake-test-font`, with its face `src` pointing to the site's font folder, which is what activating a Library font stores.
- **Font Library:** the seed installs a family `bake-test-font` with one face. It writes a small invented font file (a few hundred deterministic bytes, kept in `seed-content.json` as base64) into `wp_get_font_dir()['path']`. The `wp_font_family` and `wp_font_face` posts mirror what the Font Library stores.
- **Idempotent:** the seed deletes its own font posts and file first.

**`assert-bake.mjs` additions:**
- `assets/fonts/<file>` exists and is byte-identical to the seeded bytes.
- `theme.json` has the changed palette colour for that slug in place, the `bake-test` custom colour, and a `bake-test-font` family whose `fontFace` src is `file:./assets/fonts/<file>`.
- `theme.json` contains no `localhost:8888`, and no `fontFace` src outside `file:./assets/fonts/`.
- The manifest has `styles` with `pendingClear`.
- `plan2.json` has `driftCount === 0`, every item in step (styles included), and `fonts.needed` empty.
- The site fingerprint is unchanged: add `wp_font_family` and `wp_font_face` to the fingerprinted post types.

**The strict theme review stays 0/0.**

- [ ] **Step 1: Write the changes.** Run `php -l` and `node --check`.
- [ ] **Step 2: Commit.** `ci(bake): bake Global Styles and a Font Library font`
- [ ] **Step 3:** Push and dispatch `gh workflow run bake.yml --ref feat/bake-styles`, watch it, and iterate until both cells pass. Fix root causes, never loosen an assertion.

### Task 8: Dry run on Jon's local site, then record

- [ ] **Step 1: Run a dry run.**
  - Use the temporary `local` environment in `jonimms-theme`, as in phase 2, and run `bake local --dry-run --accept-suggested --yes-to-safe`.
  - **Expected:**
    - The Global Styles record is empty, so there is no styles item, and the templates and parts match phase 2's dry run.
    - Any `Fonts to copy` line has to be explained by a font slug that the theme files use and that is installed in the site's Font Library. Record what appears.
    - Nothing is fetched or written.
  - Delete the temporary file.
- [ ] **Step 2: Record.**
  - Add a short note to the spec's phase 3 section covering the dry run and three departures:
    - site fonts are read through `wp eval`;
    - `--only fonts` is rejected, because fonts follow the items that use them;
    - fonts are tracked by the plan rather than as manifest items.
  - Add a dated entry to `.ai/PROJECT_RULES.md` with the phase 3 rulings.
  - Commit: `docs: record bake phase 3`.
