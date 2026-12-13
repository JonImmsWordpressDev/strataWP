# Bake Phase 1 (`bake:plan`, Read-Only) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `stratawp bake:plan <environment>` reads a site's Site Editor items without writing anything and reports, for each one, whether it is in step with the theme or which side changed. It ends with the drift count. The MCP server gets the same report for local sites.

**Architecture:**

- **A pure core** in `packages/cli/src/bake/`, unit-tested with no I/O. It covers normalising and hashing, the manifest (read only), classification, the reference scanner and plan assembly.
- **Two thin site readers.** Each runs one read-only PHP script through `wp eval`: locally with a configurable WP-CLI command, remotely through the existing SSH deployer. Both return the same versioned JSON.
- **The command** wires the readers, git dates and the core together.
- **A CI job** on wp-env proves the reader against real WordPress 6.7 and latest.

**Tech Stack:** TypeScript (ESM, tsup), Vitest, commander, execa, node-ssh (through `SSHDeployer`), WP-CLI `wp eval`, PHP 8.1, `@modelcontextprotocol/sdk` + zod, GitHub Actions with wp-env.

**Spec:** `docs/superpowers/specs/2026-12-13-bake-design.md`: phase 1, plus the sections "Items bake handles", "Commands", "Deciding which side changed" (including "Items bake has never seen"), "Site-specific references" (detection only), "Environments" and "Where the code goes".

**Branch:** `feat/bake-plan`, cut from `docs/bake-spec`, which holds the approved spec and this plan. Jon wants one PR for the phase, opened after the last task and the final review. That PR carries the spec and the plan as well.

## Global Constraints

- WordPress floor 6.7 and PHP 8.1. The reader script must run on both 6.7 and the latest release.
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs. Leave the maintainer's uncommitted `.prettierignore` change alone.
- **Phase 1 writes nothing to any site or any theme file.** The reader only calls read functions. No command in this phase creates, updates or deletes posts, options or files. Exception: the CI seed script, which builds test data on wp-env only.
- `pnpm ai:check` passes, and so does `pnpm contracts:check` (the MCP snapshot).
- `pnpm review` stays at 0 errors and 0 warnings on all six themes.
- Bake reads sites through the deploy environments (`.stratawp-deploy.json` in the theme, `~/.stratawp/deploy-config.json`, `.env`). It adds no new place to keep credentials.
- The commands run from a theme directory. Running them anywhere else, the monorepo root included, fails with a clear message.
- The MCP `bake_plan` tool accepts `local` environments only.
- Fixtures use invented domains (`example.com`) and invented IDs. They never contain content copied from a real site.
- No mention of external projects or competitors in code, comments, docs, commits or branch names.

## Review Focus

1. **A `wp eval` that prints PHP notices or warnings before the JSON** (common on production): the plan still parses, because the output is read between markers. A missing marker gives a clear error naming the environment. *Task 4.*
2. **A theme folder outside git, or a file with uncommitted changes:** no date suggestion is made, the item is a conflict, and the plan says why ("file has no commit date"). *Task 2 (classification) and Task 5 (git info).*
3. **A Global Styles record with nothing customised** (`{"version": 3, "isGlobalStylesUserThemeJSON": true}`, as on jonimms.com): it is not listed and not counted as drift. *Task 2.*
4. **A malformed or unknown-version manifest** (`.stratawp-bake.json` with bad JSON or an unknown `version`): `bake:plan` stops with a message naming the file and the problem. It never treats the theme as having no manifest, because that would silently turn every item into a first contact. *Task 2.*
5. **A theme slug with characters outside `[A-Za-z0-9._-]`** (it is injected into the PHP code): rejected before anything runs on the site. *Task 4.*

---

### Task 1: Local environments in the deploy config

**Files:**
- Modify: `packages/cli/src/utils/deploy-config.ts`
- Modify: `packages/cli/src/commands/deploy/index.ts` (deploy and deploy:test refuse `local` in `createDeployer`)
- Create: `packages/cli/src/bake/environment.ts`, `packages/cli/src/bake/errors.ts`
- Test: `packages/cli/src/bake/__tests__/environment.test.ts`

**Interfaces:**
- Produces:
  - `EnvironmentConfig.type` gains `'local'`. Two new optional fields: `wpCli?: string`, a WP-CLI command line split on whitespace (for example `"pnpm --dir ../.. exec wp-env run cli wp"`), and `wpPath?: string`, passed as `--path=`.
  - `new DeployConfigManager(cwd?: string)`. It reads the project config and `.env` from `cwd`, defaulting to `process.cwd()`. Existing callers are unchanged.
  - `export class BakeError extends Error {}`, in `bake/errors.ts`, shared by every bake module.
  - In `bake/environment.ts`:

    ```ts
    export type BakeEnvironment =
      | { name: string; kind: 'local'; wpCli: string[]; wpPath?: string }
      | { name: string; kind: 'ssh'; config: EnvironmentConfig; wpPath?: string }

    export async function loadBakeEnvironment(
      themeDir: string,
      name: string
    ): Promise<BakeEnvironment>
    ```

    - It throws `BakeError` with a message naming the environment when the environment is missing, has an unsupported type (`ftp`, `git`), or is a `local` environment without `wpCli`.
    - `sftp` counts as `ssh`.
    - For remote environments, `wpPath` comes from `postDeploy.wpRootPath`.

- [ ] **Step 1: Write the failing tests.**
  - `loadBakeEnvironment` reads a project `.stratawp-deploy.json` from a temp theme dir.
  - `local` with `wpCli: "pnpm --dir ../.. exec wp-env run cli wp"` gives the argv `['pnpm','--dir','../..','exec','wp-env','run','cli','wp']`.
  - `local` without `wpCli` throws `BakeError` matching `/wpCli/`.
  - `type: 'ftp'` throws matching `/ssh or local/`.
  - An unknown name throws matching `/not found/`.
  - Deploy's `createDeployer` with `{ type: 'local' }` throws matching `/local environments are for bake/`. Export the function for the test if it isn't exported.
- [ ] **Step 2: Run them.** `pnpm --filter @stratawp/cli exec vitest run src/bake/__tests__/environment.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the test file and `pnpm --filter @stratawp/cli test`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): local environments for bake in the deploy config`

### Task 2: The pure core: normalise, hash, manifest and classification

**Files:**
- Create: `packages/cli/src/bake/{types,hash,manifest,classify,styles}.ts`
- Test: `packages/cli/src/bake/__tests__/{hash,manifest,classify,styles}.test.ts`

**Interfaces:**
- Produces, in `types.ts`:

  ```ts
  export type ItemKind = 'template' | 'part' | 'styles'
  export type ItemStatus = 'in-step' | 'bake' | 'clear' | 'conflict' | 'skipped'
  export type Basis = 'equal' | 'manifest' | 'first-contact'
  export interface Classification {
    status: ItemStatus
    basis: Basis
    suggested: boolean // true only when basis is first-contact and status is bake or clear
    reason: string // one short phrase, e.g. "database changed since last bake"
  }
  ```

- Produces, in `hash.ts`:
  - `normalise(content: string): string`. Converts CRLF and CR to LF, strips trailing spaces and tabs from each line, and strips trailing newlines.
  - `sha256(text: string): string`, as lowercase hex.
  - `stableStringify(value: unknown): string`. Object keys are sorted recursively; array order is kept.
- Produces, in `manifest.ts`:
  - `MANIFEST_FILE = '.stratawp-bake.json'`.

    ```ts
    export interface ManifestItem {
      dbHash: string
      fileHash: string | null
      bakedAt: string
      resolution: 'bake' | 'clear' | 'skip'
    }
    export interface BakeManifest {
      version: 1
      environments: Record<string, {
        items: Record<string, ManifestItem>
        menus: Record<string, { hash: string; inlinedInto: string[] }>
        pendingClear: Array<{ key: string; dbHash: string }>
        openFlags: Array<{ key: string; kind: string; line: number }>
      }>
    }
    ```

  - `readManifest(themeDir: string): Promise<BakeManifest | null>` returns `null` only when the file does not exist. Bad JSON or `version !== 1` throws `BakeError` naming `.stratawp-bake.json` and the problem.
  - Item keys are `template:<slug>`, `part:<slug>` and `styles`.
- Produces, in `classify.ts`:

  ```ts
  classifyItem(input: {
    dbContent: string
    dbModifiedGmt: string // ISO 8601
    fileContent: string | null // null: no theme file
    fileCommittedAt: string | null // null: no commit, or uncommitted changes
    manifestItem?: ManifestItem
    dbHash?: string // override, used for styles
    fileHash?: string | null // override, used for styles
  }): Classification
  ```

  It implements the spec's table and its "never seen" rules:
  - `normalise(db) === normalise(file)` gives `in-step` / `equal`.
  - **With a manifest entry:**
    - neither side changed: `skipped` when `resolution === 'skip'`, otherwise `in-step`;
    - only the database changed: `bake`;
    - only the file changed: `clear`;
    - both changed: `conflict`.
  - **Without an entry (first contact):**
    - no file gives `bake` (suggested), reason "new in the Site Editor";
    - `fileCommittedAt === null` gives `conflict`, reason "file has no commit date";
    - a database copy newer than the commit gives `bake` (suggested);
    - an older one gives `clear` (suggested);
    - equal instants give `conflict`.
- Produces, in `styles.ts`:
  - `userStyles(dbJson: string): { settings?: object; styles?: object } | null` returns `null` when both are absent or empty.
  - `stylesInStep(user, themeJson: object): boolean`. True when every leaf of `user` equals the same path in `themeJson`; arrays are compared whole.
  - `stylesDbHash(user): string`, which is `sha256(stableStringify(user))`.
  - `stylesFileHash(user, themeJson): string`, the hash of `themeJson` picked at `user`'s leaf paths.

- [ ] **Step 1: Write the failing tests.**
  - **hash:**
    - `normalise('a \r\nb\t\n\n')` is `'a\nb'`;
    - `stableStringify({b:1,a:{d:1,c:2}})` is `'{"a":{"c":2,"d":1},"b":1}'`;
    - `sha256('')` is `'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'`.
  - **manifest:**
    - a missing file gives `null`;
    - `'{bad'` throws matching `/\.stratawp-bake\.json.*JSON/`;
    - `{"version":2}` throws matching `/version 2/`.
  - **classify:** one test per row of the spec's table, plus:
    - each first-contact case: no file; `fileCommittedAt` null; db `2026-08-09T19:38:05Z` vs commit `2026-11-19T10:00:00Z` gives `clear` suggested; db `2025-07-08T23:00:12Z` vs commit `2025-06-28T12:00:00Z` gives `bake` suggested; equal instants give conflict;
    - CRLF-only differences give `in-step`/`equal`;
    - `suggested` is `false` for every manifest-based result.
  - **styles:**
    - `userStyles('{"version":3,"isGlobalStylesUserThemeJSON":true}')` is `null`;
    - a user palette colour already in `theme.json` gives `stylesInStep` true;
    - a changed colour gives false;
    - `stylesFileHash` ignores keys of `theme.json` the user didn't set.
- [ ] **Step 2: Run them.** `pnpm --filter @stratawp/cli exec vitest run src/bake`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above. Use `node:crypto` for SHA-256.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): bake core for hashing, the manifest and classification`

### Task 3: The reference scanner (detection only)

**Files:**
- Create: `packages/cli/src/bake/references.ts`
- Test: `packages/cli/src/bake/__tests__/references.test.ts`

**Interfaces:**
- Produces:

  ```ts
  export interface Reference {
    kind: 'menu' | 'part-theme-attr' | 'site-url' | 'image' | 'uploads-url' | 'synced-pattern' | 'numeric-ref'
    line: number // 1-based line in the database content
    detail: string // e.g. "menu 6", "https://example.com/about/"
    fixable: boolean // true for menu, part-theme-attr and site-url (phase 2 fixes these); false = a flag
  }
  scanReferences(content: string, homeUrl: string): Reference[]
  ```

  - `menu`: `wp:navigation` with a numeric `"ref"`.
  - `part-theme-attr`: `wp:template-part` with a `"theme"` attribute.
  - `site-url`: an absolute URL starting with `homeUrl` that is not under `wp-content/uploads`.
  - `image`: `wp:image`, `wp:cover` or `wp:media-text` with a numeric `"id"`.
  - `uploads-url`: any `wp-content/uploads/` URL.
  - `synced-pattern`: `wp:block` with `"ref"`.
  - `numeric-ref`: any other block comment with a numeric `"ref"` or `"id"`.
  - A single reference is reported once, under its most specific kind.

- [ ] **Step 1: Write the failing tests**, using invented fixtures shaped like jonimms.com's:
  - a header containing `<!-- wp:navigation {"ref":6,"overlayMenu":"mobile"} /-->` gives `[{kind:'menu', line:<its line>, detail:'menu 6', fixable:true}]`;
  - a sidebar with `<img src="https://example.com/wp-content/uploads/2026/01/a.jpg">` inside `wp:image {"id":42}` gives one `image` flag, not a second `uploads-url` for the same line;
  - `<!-- wp:template-part {"slug":"header","theme":"demo"} /-->` gives `part-theme-attr`;
  - `<a href="https://example.com/about/">` with `homeUrl` `https://example.com` gives `site-url`;
  - `<!-- wp:block {"ref":17} /-->` gives `synced-pattern`;
  - content with none of these gives `[]`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement `scanReferences`.** Scan block comments by line with a regex over `<!-- wp:<name> <json> /?-->` (names may contain `/`), parse the JSON, and scan URLs in the rest of the line.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): detect site-specific references in Site Editor content`

### Task 4: The site reader (`wp eval`, local and SSH)

**Files:**
- Create: `packages/cli/src/bake/reader-script.ts` (the PHP as an exported string), `packages/cli/src/bake/reader.ts`
- Test: `packages/cli/src/bake/__tests__/reader.test.ts`

**Interfaces:**
- Consumes: `BakeEnvironment` and `BakeError` (Task 1).
- Produces:

  ```ts
  export const READER_VERSION = 1
  export interface SiteItem {
    type: 'wp_template' | 'wp_template_part'
    slug: string
    title: string
    content: string
    modifiedGmt: string // ISO 8601 UTC
    area: string | null
    origin: string | null
    plugin: string | null
  }
  export interface SiteSnapshot {
    readerVersion: 1
    site: { homeUrl: string; wpVersion: string; activeStylesheet: string }
    theme: string
    templates: SiteItem[]
    globalStyles: { content: string; modifiedGmt: string } | null
    navigation: Array<{ id: number; title: string; content: string; modifiedGmt: string }>
    syncedPatterns: Array<{ id: number; title: string }>
    otherThemes: Array<{ type: string; slug: string; theme: string }>
  }
  export type Exec = (cmd: string, args: string[]) => Promise<string> // test seam
  buildReaderCode(themeSlug: string): string // throws BakeError unless themeSlug matches /^[A-Za-z0-9._-]+$/
  parseReaderOutput(stdout: string, environment: string): SiteSnapshot // reads between the markers; throws BakeError naming the environment
  readSite(env: BakeEnvironment, themeSlug: string, exec?: Exec): Promise<SiteSnapshot>
  ```

- The PHP script:
  - It prints `<<<STRATAWP-BAKE>>>` + `wp_json_encode($data)` + `<<<END-STRATAWP-BAKE>>>`. The theme slug is embedded as a PHP string literal produced by `JSON.stringify`, after the slug check.
  - It uses only read functions:
    - `get_posts` (types `wp_template` and `wp_template_part`, `post_status` `publish`, `numberposts` -1, `tax_query` on `wp_theme` = slug);
    - `get_block_template( "$slug//$name", $type )` for `area`, `origin` and `plugin`;
    - the theme's `wp_global_styles` post (`WP_Theme_JSON_Resolver::get_user_global_styles_post_id()` when the slug is the active stylesheet, otherwise the `wp_global_styles` post with the `wp_theme` term);
    - `get_posts` for `wp_navigation` and `wp_block`;
    - a second template and Global Styles query without the theme filter, for `otherThemes`;
    - `home_url()`, `get_bloginfo('version')`, `get_stylesheet()`.
  - Dates come from `post_modified_gmt`, formatted as ISO 8601 with `Z`.
- `readSite` runs the code differently per environment kind:
  - **`local`:** runs `[...wpCli, 'eval', code, ...(wpPath ? ['--path=' + wpPath] : [])]` with execa, as argv with no shell.
  - **`ssh`:** connects an `SSHDeployer` and runs `wp eval <single-quoted code>[ --path=...]` through `executeCommand`. Single quotes are escaped as `'\''`. It disconnects in `finally`.

- [ ] **Step 1: Write the failing tests.**
  - `buildReaderCode('jonimms-theme')` contains `"jonimms-theme"`.
  - `buildReaderCode("x'; system('id'); '")` throws `BakeError`.
  - `parseReaderOutput('PHP Warning: foo\n<<<STRATAWP-BAKE>>>{...valid...}<<<END-STRATAWP-BAKE>>>\n', 'production')` parses.
  - Output without markers throws matching `/production.*no bake data/`.
  - `readerVersion: 2` throws matching `/reader version/`.
  - `readSite` for `local` calls `exec` with `wpCli[0]` and the args ending in `eval`, the code and `--path=/srv/wp`.
  - `readSite` for `ssh` is tested with a stub deployer through the `exec` seam: the command starts with `wp eval '` and survives a code string containing `'`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS. (Task 8 runs the PHP itself against WordPress in CI.)
- [ ] **Step 5: Commit.** `feat(cli): read Site Editor items from a site with wp eval`

### Task 5: Plan assembly and output

**Files:**
- Create: `packages/cli/src/bake/plan.ts`, `packages/cli/src/bake/git.ts`, `packages/cli/src/bake/format.ts`, `packages/cli/src/bake/index.ts` (re-exports the public bake API)
- Test: `packages/cli/src/bake/__tests__/{plan,git,format}.test.ts`

**Interfaces:**
- Consumes: Tasks 2 to 4.
- Produces:
  - `fileCommittedAt(themeDir: string, relPath: string): Promise<string | null>`. Returns `git log -1 --format=%cI -- <relPath>`, run in `themeDir`. It returns `null` when the folder isn't in git, the file has no commit, or `git status --porcelain -- <relPath>` is non-empty.
  - The plan types and builder:

    ```ts
    export interface PlanItem {
      key: string
      kind: ItemKind
      slug: string | null
      file: string // 'templates/x.html' | 'parts/x.html' | 'theme.json'
      classification: Classification
      dbModifiedGmt: string
      fileCommittedAt: string | null
      references: Reference[]
      origin: string | null
      plugin: string | null
    }
    export interface BakePlan {
      environment: string
      theme: string
      site: SiteSnapshot['site']
      items: PlanItem[]
      notBaked: Array<{ kind: 'synced-pattern'; title: string }>
      otherThemes: SiteSnapshot['otherThemes']
      openMenus: Array<{ id: number; title: string; inlinedInto: string[] }> // manifest menus whose hash changed
      driftCount: number // items whose status is not in-step
      warnings: string[] // e.g. active theme differs, folder not in git
    }
    buildPlan(input: {
      environment: string
      themeDir: string
      snapshot: SiteSnapshot
      manifest: BakeManifest | null
      only?: ItemKind[]
      committedAt: (relPath: string) => Promise<string | null>
    }): Promise<BakePlan>
    formatPlanText(plan: BakePlan): string
    ```

  - The `--json` output is `JSON.stringify(plan, null, 2)`.
- **Rules:**
  - A part's file is `parts/<slug>.html`, a template's `templates/<slug>.html`, and Global Styles map to `theme.json` (through `styles.ts`; a `null` from `userStyles` means no item).
  - Items whose classification is `in-step` are counted but not printed one per line. The text output prints "N in step" instead.
  - When `snapshot.site.activeStylesheet !== snapshot.theme`, the plan adds the warning "the site's active theme is <x>; planning for <theme>".
  - The text format follows the spec's sample:
    - one line per item: file, reason, arrow, action;
    - `(suggested, first contact: database <date>, file <date>)` for suggestions;
    - fixable references as notes, for example `(menu 6 to inline)`;
    - flags marked `⚑`, with the line number;
    - then "not baked (synced pattern)" lines, "other theme, ignored" lines and the warnings;
    - last, `Drift: N item(s) differ from the theme.`
- [ ] **Step 1: Write the failing tests.**
  - **`buildPlan`** with a fixture snapshot modelled on the jonimms.com shapes: six templates and parts, an empty Global Styles record, a leftover theme's styles, one synced pattern and menu 6, all with invented content. Use a temp theme dir holding the six files, committed dates passed through `committedAt`, and no manifest. Assert:
    - `driftCount === 6`;
    - page, header and footer are `bake` suggested, and single, archive and front-page are `clear` suggested;
    - the header carries a `menu` reference;
    - the empty styles record isn't listed;
    - the synced pattern is in `notBaked`;
    - the leftover theme is in `otherThemes`.
  - `only: ['parts']` lists only parts.
  - **`fileCommittedAt`** in a temp git repo: a committed file gives its ISO date; after modifying it, `null`; outside a repo, `null`.
  - **`formatPlanText`** snapshot of the fixture plan, checked into `__tests__/__snapshots__`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): assemble and print the bake plan`

### Task 6: The `bake:plan` command, the `@stratawp/cli/bake` export and docs

**Files:**
- Create: `packages/cli/src/commands/bake.ts`
- Modify:
  - `packages/cli/src/program.ts` (register the command beside the sync commands);
  - `packages/cli/tsup.config.ts` (entry `'bake/index': 'src/bake/index.ts'`);
  - `packages/cli/package.json` (`exports['./bake']`, with `types` and `import` like `./generators`).
- Modify:
  - `CLAUDE.md`: under "CLI Command Structure", add a line for `bake.ts`. Under "Deployment System", describe the `local` environment type and `bake:plan`.
- Create: `.changeset/bake-plan.md` (`'@stratawp/cli': minor`)
- Test: `packages/cli/src/__tests__/bake-command.test.ts`, plus a case in `packages/cli/src/__tests__/program-options.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 5.
- Produces:
  - `bakePlanCommand(environment: string, options: { only?: string; json?: boolean; theme?: string }, deps?: { readSite?: typeof readSite; cwd?: string }): Promise<void>`.
  - **Theme-dir guard:** it refuses unless `cwd` contains a `style.css` with a `Theme Name:` header, and refuses when `cwd` contains `pnpm-workspace.yaml`. The message says to run it from a theme directory.
  - **Theme slug:** `--theme`, otherwise the basename of `cwd`.
  - **`--only`:** accepts a comma list of `templates`, `parts` and `styles`. `fonts` is rejected with "fonts arrive in a later bake phase".
  - **Errors:** a `BakeError` prints its message in red and sets `process.exitCode = 1`. Other errors are rethrown.
  - **Output:** `--json` prints only the JSON.
- [ ] **Step 1: Write the failing tests.**
  - With a temp theme dir, a `.stratawp-deploy.json` defining a `local` environment, and a stub `readSite` returning the Task 5 fixture snapshot:
    - text output contains `Drift: 6 item(s)`;
    - `--json` output parses and has `driftCount: 6`;
    - running from a dir with `pnpm-workspace.yaml` sets `exitCode` 1 and prints `/theme directory/`;
    - `--only fonts` prints `/later bake phase/`.
  - `program-options.test.ts`: `bake:plan` is registered with `--only`, `--json` and `--theme`, and the options reach the action (camelCase handling as in `option-handling.test.ts`).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**, then run `pnpm --filter @stratawp/cli build` and check that `node packages/cli/dist/index.js bake:plan --help` lists the options.
- [ ] **Step 4: Run** `pnpm --filter @stratawp/cli test` and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(cli): stratawp bake:plan`

### Task 7: The MCP `bake_plan` tool (local environments only)

**Files:**
- Modify: `packages/mcp/src/tools.ts`, `packages/mcp/src/server.test.ts`
- Modify: `packages/mcp/contracts/tools.snapshot.json` (regenerated by `pnpm contracts:check`)
- Modify: `CLAUDE.md` (the MCP line lists the new read-only tool)

**Interfaces:**
- Consumes: `loadBakeEnvironment`, `readSite`, `readManifest`, `buildPlan`, `fileCommittedAt` and `formatPlanText` from `@stratawp/cli/bake`.
- Produces: tool `bake_plan`.
  - Input: `{ themeDir: string (absolute), environment: string, only?: ('templates'|'parts'|'styles')[] }`.
  - Output: `structuredContent` is the `BakePlan`, and `content` is `formatPlanText(plan)`.
  - Description: starts "Read-only." and says it only reads local environments.
  - A non-`local` environment returns `isError: true`, with "bake_plan only reads local environments; run `stratawp bake:plan <env>` yourself for remote sites".
  - `ToolDeps` gains `readSite?` as a test seam, following the existing `capturePages` seam.
- [ ] **Step 1: Write the failing tests** in `server.test.ts`:
  - The tool is listed.
  - With a stub `readSite` and a temp theme dir holding a `local` environment, it returns `structuredContent.driftCount`.
  - An `ssh` environment returns `isError` with `/only reads local environments/`, and the stub is never called.
- [ ] **Step 2: Run them.** `pnpm --filter @stratawp/mcp test`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run `pnpm contracts:check` and commit the regenerated snapshot.
- [ ] **Step 4: Run** `pnpm --filter @stratawp/mcp test` and `pnpm contracts:check`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat(mcp): read-only bake_plan tool for local sites`

### Task 8: The CI job that runs the reader against real WordPress

**Files:**
- Create: `.github/workflows/bake.yml`, `e2e/bake/seed.php`, `e2e/bake/assert-plan.mjs`
- Modify: `.wp-env.json` (map `e2e/bake` into `wp-content/stratawp-bake`, as it does for `e2e/parity`)

**Interfaces:**
- Consumes: the built CLI (`packages/cli/dist/index.js`).

**The workflow:**
- On `pull_request` and `workflow_dispatch`, a matrix of `wp: ['6.7', 'latest']` on the basic theme.
- It reuses `parity.yml`'s steps for setup, pinning WordPress, starting wp-env, activating the theme (with the retry and the active-stylesheet check) and waiting. WooCommerce isn't needed.
- It records `wp post list --post_type=wp_template,wp_template_part,wp_global_styles --format=count` to `before.txt`.
- It runs `pnpm exec wp-env run cli wp eval-file wp-content/stratawp-bake/seed.php`, then records the count again to `seeded.txt`.
- It writes `examples/basic-theme/.stratawp-deploy.json` with a single `local` environment `ci` whose `wpCli` is `"pnpm --dir ../.. exec wp-env run cli wp"`. Copy the minimal `defaults` shape `DeployConfigManager` expects.
- From `examples/basic-theme`, it runs `node ../../packages/cli/dist/index.js bake:plan ci --json > plan.json`.
- It records the count again to `after.txt`.
- It runs `node e2e/bake/assert-plan.mjs examples/basic-theme/plan.json seeded.txt after.txt`.

**`seed.php` creates, for the `basic-theme` theme:**
- a `wp_template` copy of `index` whose content differs from `templates/index.html`;
- a custom template `landing`, which has no file;
- a `wp_navigation` post, and a `wp_template_part` copy of `header` that references it with `"ref"`;
- a `wp_global_styles` record adding a palette colour `bake-test`.

Each post gets the `wp_theme` term `basic-theme`, and the part gets the `wp_template_part_area` term `header`. The script is idempotent: it deletes its own earlier posts by slug before creating them.

**`assert-plan.mjs`** uses `node:assert/strict` to check:
- `driftCount === 4`;
- `template:index` isn't `in-step` (the CI checkout's commit date is close to the seed time, so either a suggestion or a conflict is valid);
- `template:landing` is `bake`, suggested, with the reason "new in the Site Editor";
- `part:header` has a `menu` reference;
- `styles` is present and not `in-step`;
- `site.wpVersion` starts with `6.7` in the 6.7 cell (pass the expected prefix as an env var);
- `seeded.txt` equals `after.txt`: the plan wrote nothing.

- [ ] **Step 1: Write `seed.php`, `assert-plan.mjs` and `bake.yml`.**
- [ ] **Step 2: Lint the PHP locally** with `php -l e2e/bake/seed.php`. Expected: "No syntax errors". Run `node --check e2e/bake/assert-plan.mjs`.
- [ ] **Step 3: Commit.** `ci(bake): run bake:plan against WordPress 6.7 and latest`
- [ ] **Step 4: Push the branch and dispatch the workflow** (`gh workflow run bake.yml --ref feat/bake-plan`). Expected: both cells pass. Fix any failure at its root cause in the reader or the seed, never by loosening an assertion.

### Task 9: Run it against real sites, then record the result

- [ ] **Step 1: Local jonimms.com (read-only).**
  - In `~/Local Sites/jonimms/app/public/wp-content/themes/jonimms-theme`, use a temporary, untracked `.stratawp-deploy.json`. Give it a `local` environment whose `wpCli` is `/Applications/Local.app/Contents/Resources/extraResources/bin/wp-cli/posix/wp` and whose `wpPath` is the site's `app/public`.
  - Run the built CLI's `bake:plan local`.
  - **Expected** (the spec's evidence):
    - drift 6;
    - suggestions of bake for page, header and footer, and clear for single, archive and front-page;
    - the header shows menu 6;
    - the sidebar part flags an uploads image (if it belongs to this theme);
    - the empty Global Styles record isn't listed.
  - Delete the temporary file afterwards. Commit nothing to that repository.
- [ ] **Step 2: Production (Jon's go-ahead needed).** Ask Jon in chat before connecting: "Run `bake:plan production` against jonimms.com? It is read-only: one `wp eval` over SSH." Only after his yes, run it from the jonimms-theme folder with its existing deploy config, and record the drift count. If he declines, record that it wasn't run.
- [ ] **Step 3: Record the result.**
  - Update the spec's Product gate "Baseline → target" row with the measured production drift (or "not measured").
  - Add a dated entry to `.ai/PROJECT_RULES.md`.
  - If production shows 0 drift, say so plainly in the PR, because the spec says to stop after phase 1 in that case.
  - Commit: `docs: record the bake:plan baseline`.
