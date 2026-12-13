# Bake Phase 4 (Clearing on Deploy) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** after a successful deploy, `stratawp deploy` offers to remove the database copies that bake captured, so the site renders the theme's files. The same step runs on its own as `stratawp bake:clear <environment>`. Two things have to be in place before any clearing ships:

- **Menu refresh.** Bake refreshes an item whose inlined menu was edited after the bake.
- **Open flags survive a clear.** Open flags keep being listed after their database copy is gone.

**Architecture:**

- **Clearing is a separate read-check-write step, and the only one in bake's workflow that writes to a site.**
- **What gets cleared.** Each entry in the manifest's `pendingClear` is checked against a fresh read of the site:
  - Entries whose database copy changed since the bake are skipped and reported.
  - Entries whose inlined menu changed are also skipped. The user runs `bake` to refresh them first.
- **How it's cleared.** One `wp eval` script clears the rest:
  - It moves template and part posts to the trash.
  - It resets the Global Styles record to an empty user record.
  - It acts only when each post's `post_modified_gmt` still matches what the check read.
- **After a clear,** the manifest drops each entry that was cleared and keeps the rest.
- **Wiring.** `bake:clear` and the deploy hook share one `clearBaked()` function.

**Tech Stack:** TypeScript (ESM), Vitest, WP-CLI `wp eval` (PHP 8.1), the existing SSH deployer, GitHub Actions with wp-env.

**Spec:** `docs/superpowers/specs/2026-12-13-bake-design.md`. Read:

- "Clearing (phase 4)";
- "Environments";
- phase 2's note: "Before phase 4, bake must be able to refresh an item whose inlined menu changed, because clearing makes the stale links permanent";
- "Calls made in this doc": `deploy --force` never clears; `--clear-baked`; `bake:clear`.

**Branch:** `feat/bake-clear`, cut from `docs/bake-phase4-plan`, which holds this plan on top of `main`. One PR for the phase, carrying the plan and the code, opened after the last task and the final review.

## Global Constraints

- WordPress floor 6.7, PHP 8.1. The clear script runs on 6.7 and latest.
- pnpm only. Stage files by explicit path, never `git add -A` or `git add .`. No attribution lines in commits or PRs. Leave the maintainer's uncommitted `.prettierignore` change alone.
- **Clearing only ever happens after an explicit confirmation**, through one of these:
  - an interactive yes;
  - `deploy --clear-baked`;
  - `bake:clear --yes`.
- **Never clears without that confirmation:**
  - `deploy --force`, which skips the upload confirmation only;
  - `--dry-run`;
  - a run with no TTY and no flag.
- **Clearing happens after a successful upload, and only for keys in this environment's `pendingClear`.** Nothing else on the site is touched:
  - other themes' records;
  - synced patterns;
  - navigation posts;
  - Font Library posts.
- **An item edited again since the bake is never cleared.** It's skipped and reported. The check runs in TypeScript, against the hash bake saw, and again in PHP, against the `post_modified_gmt` the check read, so a race between the two can't slip through.
- **Clearing is reversible:**
  - Template and part posts go to the trash, and their IDs are printed so `wp post untrash <id>` restores them.
  - The Global Styles record is reset to `{"version":3,"isGlobalStylesUserThemeJSON":true}`. That is what the Site Editor's "Reset styles" saves. The previous content is printed as a one-line backup only with `--verbose`; it is never written to a file.
- **A key with no theme file is never cleared,** even if it is in `pendingClear`. This can happen if the file was deleted after the bake.
- **`.stratawp-bake.json` and `.stratawp-bake-staging/` are never uploaded by deploy.**
- `pnpm ai:check` and `pnpm contracts:check` pass. `pnpm review` stays at 0 errors and 0 warnings on all six themes.
- Fixtures use invented names, domains and IDs only. Tests never open an SSH session: the deployer and `wp eval` are injected.
- No mention of external projects or competitors in code, comments, docs, commits or branch names.

## Review Focus

1. **A menu edited on the site after the bake, with the part still queued for clearing.** Expected: the plan shows the part as `bake` (refresh, a safe change). `bake:clear` skips it, saying "run stratawp bake to refresh the menu first". After `bake`, the file has the new links and the clear goes ahead. *Tasks 1 and 3.*
2. **An admin edits a baked template between `bake` and `deploy`.** Expected: the clear skips it with the reason, and the manifest keeps it in `pendingClear`. The next `bake:plan` shows a conflict or a bake, as the manifest decides. *Tasks 3 and 6.*
3. **The deploy upload fails, or validation fails.** Expected: nothing is cleared, and a later `bake:clear` can still run. *Task 4.*
4. **Open flags after a clear.** Expected: a cleared part whose file still has an uploads image keeps showing in `bake:plan` under "Open flags". *Task 2.*
5. **`deploy --force` without a TTY.** Expected: the upload goes ahead without a prompt, but nothing is cleared, and a note names `--clear-baked` and `bake:clear`. *Task 4.*

---

### Task 1: Refresh items whose inlined menu changed

**Files:**
- Modify: `packages/cli/src/bake/plan.ts`, `packages/cli/src/bake/format.ts`
- Test: `packages/cli/src/bake/__tests__/plan.test.ts`, `packages/cli/src/bake/__tests__/prepare.test.ts`, `packages/cli/src/bake/__tests__/format.test.ts`

**Interfaces:**
- **Consumes:**
  - the existing `openMenus` computation (manifest `menus[id].hash` against the site's current `wp_navigation` content);
  - `classifyItem`;
  - `prepareBake`, which already re-inlines menus with `makePortable` and calls `recordMenu`.
- **Produces:**
  - In `buildPlan`, a template or part whose classification is `in-step` and whose file is listed in an open menu's `inlinedInto` becomes `{ status: 'bake', basis: 'manifest', suggested: false, reason: 'menu <id> "<title>" was edited after it was inlined; refresh' }`. A refresh is a safe change, because only the site side moved, so it counts in `driftCount`.
  - `PlanItem` gains `refreshMenus?: number[]`.
  - `formatPlanText` prints `(refresh menu <id>)` next to the item.
  - The old "menu edited since it was inlined" warning line stays only for menus whose files aren't in the plan, for example when their database copy is already cleared.
- **The bake itself isn't new code.** It bakes from the item's database content, which still carries `ref`, so `makePortable` inlines the current menu and `recordMenu` stores the new hash. Add tests proving that the existing `prepareBake` refreshes the file and the menu hash, and that the next plan is `in-step`.
- **Ruling:** once the database copy is cleared, the site renders the file's inline links, so the `wp_navigation` post no longer drives the header. A refresh is therefore only possible, and only needed, before clearing. After a clear, a stale-menu warning for that file is replaced by nothing. Task 2's open-menu filter drops menus whose `inlinedInto` keys were all cleared.

- [ ] **Step 1: Write the failing tests.**
  - `plan.test.ts`:
    - The manifest's `menus['6'] = { hash: H_old, inlinedInto: ['parts/header.html'] }`. The item `part:header` is in step through the manifest, and the navigation content now hashes to `H_new`. The result is `status 'bake'`, `refreshMenus [6]`, and `driftCount` 1.
    - The same setup with the navigation unchanged stays `in-step`.
  - `prepare.test.ts`: deciding `bake` for that item writes `parts/header.html` with the new links and records `menus['6'].hash = H_new`. Running `buildPlan` again on the outputs gives `in-step`.
  - `format.test.ts`: the plan text contains `(refresh menu 6)`.
- [ ] **Step 2: Run** `pnpm --filter @stratawp/cli exec vitest run src/bake`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the bake tests and the CLI suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(cli): bake refreshes items whose inlined menu changed`.

### Task 2: Open flags and menus that outlive the database copy

**Files:**
- Modify: `packages/cli/src/bake/plan.ts`
- Test: `packages/cli/src/bake/__tests__/plan.test.ts`

**Interfaces:**
- **Produces:**
  - The open-flag rescan in `buildPlan` loops over the keys in the manifest's `openFlags`, not over the snapshot's templates.
  - Each key maps to a file:
    - `template:<slug>` becomes `templates/<slug>.html`;
    - `part:<slug>` becomes `parts/<slug>.html`;
    - `styles` becomes `theme.json` (keep the existing styles rescan).
  - A key whose file no longer exists produces no flags.
  - `openMenus` lists only menus with at least one `inlinedInto` file whose item is still on the site, or not yet cleared. A cleared key is one with no database copy in the snapshot and no `pendingClear` entry.
  - `--only` still filters the rescan by kind.
- [ ] **Step 1: Write the failing tests.**
  - The manifest's `openFlags` has `{ key: 'part:sidebar', kind: 'uploads', … }`, the snapshot has no `part:sidebar`, and `parts/sidebar.html` contains an uploads image. `plan.openFlags` lists it with the file line.
  - The same case with the file deleted lists nothing.
  - A menu whose only `inlinedInto` key was cleared isn't listed in `openMenus`.
  - Existing open-flag tests stay green.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `fix(cli): bake plan keeps open flags after the database copy is cleared`.

### Task 3: `clearBaked`, the check-then-clear core

**Files:**
- Create: `packages/cli/src/bake/clear-script.ts` (builds the PHP), `packages/cli/src/bake/clear.ts`
- Modify: `packages/cli/src/bake/manifest.ts`, `packages/cli/src/bake/index.ts`
- Test: `packages/cli/src/bake/__tests__/clear.test.ts`, `packages/cli/src/bake/__tests__/clear-script.test.ts`

**Interfaces:**
- **Consumes:**
  - `readSite` (the snapshot), `userStyles` and `stylesDbHash`;
  - `sha256(normalise(content))`, the same item hash the plan uses;
  - `buildPlan`, for `openMenus` and refreshes;
  - `runWpEval` and `phpMarker` from `wp-exec.ts`;
  - `readManifest` and `serializeManifest`.
- **Produces:**

  ```ts
  export interface ClearCandidate {
    key: string // 'template:<slug>' | 'part:<slug>' | 'styles'
    postId: number
    modifiedGmt: string
    title: string
  }
  export interface ClearCheck {
    ready: ClearCandidate[]
    skipped: Array<{ key: string; reason: string }>
  }
  checkPendingClears(input: {
    environment: string
    themeDir: string
    snapshot: SiteSnapshot
    manifest: BakeManifest
    plan: BakePlan
  }): Promise<ClearCheck>
  buildClearCode(themeSlug: string, candidates: ClearCandidate[]): string
  runClear(env: BakeEnvironment, themeSlug: string, candidates: ClearCandidate[], deps?: WpEvalDeps): Promise<ClearResult>
  export interface ClearResult {
    cleared: Array<{ key: string; postId: number; action: 'trashed' | 'reset' }>
    failed: Array<{ key: string; reason: string }>
  }
  clearedManifest(manifest: BakeManifest, environment: string, cleared: string[]): BakeManifest // drops those pendingClear entries only
  ```

- **`checkPendingClears` skip reasons,** exact text:
  - `not on the site` when there's no database copy any more. The entry is also dropped from `pendingClear`, because there's nothing left to clear.
  - `edited on the site since the bake` when the database hash differs from the `pendingClear` `dbHash`.
  - `menu <id> was edited after it was inlined; run stratawp bake to refresh it first` when the key is in a plan item with `refreshMenus`.
  - `no theme file` when the key's file is missing.
  - `other theme` as a guard: the post's `wp_theme` term isn't the theme being cleared.
- **The PHP script:**
  - Template and part candidates: if the post exists, is of the expected type, has the theme term, and its `post_modified_gmt` equals `modifiedGmt`, it calls `wp_trash_post( $id )`. Otherwise it reports the reason.
  - The styles candidate: if `post_modified_gmt` matches, it calls `wp_update_post` with `post_content` set to `wp_json_encode( array( 'version' => 3, 'isGlobalStylesUserThemeJSON' => true ) )`, then `wp_get_global_styles` clean-up through `wp_clean_theme_json_cache()` when that exists.
  - Input is passed as one JSON literal, from `JSON.stringify`, then decoded in PHP, with numeric IDs validated in PHP. Output goes between its own markers.
  - It calls no other write function. A test asserts the code contains only `wp_trash_post` and `wp_update_post` as write calls.

- [ ] **Step 1: Write the failing tests.**
  - `checkPendingClears` covers each skip reason with exact text, plus a ready candidate for an unchanged `template:single` and an unchanged `styles` record, using the hash `stylesDbHash(userStyles(content))`.
  - `buildClearCode` embeds the candidates as JSON. It contains `wp_trash_post` and `wp_update_post`, and no `wp_delete_post`, `wp_insert_post` or `update_option`.
  - `runClear` with a stub exec returns `{ cleared, failed }` parsed from the markers. Missing markers throw a `BakeError`.
  - `clearedManifest` removes only the named keys from `pendingClear`. Items, menus and openFlags are unchanged.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the bake tests and the CLI suite. Expected: PASS. The PHP is proven in CI (Task 6).
- [ ] **Step 5: Commit** `feat(cli): check and clear the database copies bake captured`.

### Task 4: `bake:clear` and the deploy hook

**Files:**
- Modify: `packages/cli/src/commands/bake.ts` (add `bakeClearCommand`), `packages/cli/src/program.ts`, `packages/cli/src/commands/deploy/index.ts`, `packages/cli/src/utils/file-filter.ts`
- Test: `packages/cli/src/__tests__/bake-command.test.ts`, the deploy command tests (find the existing deploy test file; create `packages/cli/src/__tests__/deploy-clear.test.ts` if none fits), and `packages/cli/src/utils/__tests__/file-filter.test.ts` (or the existing file-filter tests)

**Interfaces:**
- **Consumes:** Task 3, plus `loadBakeEnvironment` and `assertThemeDir`.
- **Shared function:**

  ```ts
  clearBaked(options: { environment: string; themeDir: string; confirm: 'ask' | 'yes' | 'never'; dryRun?: boolean; verbose?: boolean }, deps?): Promise<{ cleared: number; skipped: number; failed: number }>
  ```

  It runs these steps in order:
  1. read the manifest; with no `pendingClear` for the environment, print `Nothing to clear.` and stop;
  2. call `readSite`, then `buildPlan`, then `checkPendingClears`;
  3. print the ready list and the skipped list;
  4. with `dryRun`, stop there;
  5. ask or skip, per `confirm`;
  6. call `runClear`;
  7. write the manifest through `clearedManifest`, using the staged writer's manifest-only path or an atomic write (temp file, then rename);
  8. print each result.

  A trashed post prints `trashed <key> (post <id>) — restore with: wp post untrash <id>`. The styles reset prints `reset Global Styles (post <id>)`. Then it prints `Commit .stratawp-bake.json.`
- **`stratawp bake:clear <environment> [--yes] [--dry-run] [--verbose] [--theme <slug>]`:**
  - It runs from a theme directory, like `bake`.
  - With no TTY and no `--yes`, it prints the list and `Not cleared: run with --yes to clear without a prompt.` and exits 1.
  - It supports `local` and `ssh` environments.
- **`stratawp deploy`:**
  - After a successful deploy (`result.success`, validation included), when the theme's `.stratawp-bake.json` has `pendingClear` for this environment, deploy calls `clearBaked`, using the deploy environment's name.
  - `--clear-baked` means `confirm: 'yes'`.
  - `--dry-run` shows the list without asking (`dryRun: true`).
  - `--force` without `--clear-baked` means `confirm: 'ask'` with a TTY, and `'never'` without one.
  - `'never'` prints `N database copies are waiting to be cleared; run stratawp bake:clear <env> or deploy with --clear-baked.`
  - A failed upload or failed validation never calls `clearBaked`.
  - A clear failure is reported but doesn't turn a successful deploy into a failure (exit 0). The message says so.
- **The file filter's always-excluded list gains** `.stratawp-bake.json` and `.stratawp-bake-staging/`.
- [ ] **Step 1: Write the failing tests.** Use an injected `readSite`, `runClear` and deployer.
  - `bake:clear local --yes` clears the ready candidates and updates the manifest.
  - `--dry-run` calls neither `runClear` nor a manifest write.
  - With no TTY and no `--yes`, it exits 1 without calling `runClear`.
  - deploy success with `--clear-baked` calls `clearBaked` with `confirm 'yes'`.
  - deploy success with `--force` and no TTY calls it with `confirm 'never'` and prints the note.
  - A failed deploy doesn't call it.
  - The file filter excludes both bake paths.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Register `bake:clear` in `program.ts` next to `bake`.
- [ ] **Step 4: Run** the CLI suite, `pnpm --filter @stratawp/cli typecheck`, prettier and eslint. Expected: PASS.
- [ ] **Step 5: Commit** `feat(cli): stratawp bake:clear and clearing after deploy`.

### Task 5: Docs and changeset

**Files:**
- Modify: `CLAUDE.md` (the bake paragraph and the deploy commands), `docs/deployment/getting-started.md`
- Create: `.changeset/bake-clear.md` (`'@stratawp/cli': minor`)

**Content:**
- **`bake:clear` and the deploy hook:** when each runs, what confirms it, `--clear-baked`, that `--force` never clears, and `--dry-run`.
- **What clearing does:** it moves template and part posts to the trash (restored with `wp post untrash`), and resets Global Styles the way "Reset styles" does.
- **What it skips:** items edited again since the bake, items with an edited menu (run `bake` first), and items with no theme file.
- **After clearing,** commit the manifest.
- **The full workflow in one short block:** `bake:plan`, `bake`, commit, `deploy` (clears), then commit the manifest.
- [ ] **Step 1: Write the docs and the changeset.** Run prettier.
- [ ] **Step 2: Run** `pnpm ai:check`. Expected: PASS.
- [ ] **Step 3: Commit** `docs: bake clearing on deploy and bake:clear`.

### Task 6: CI: clear on wp-env (WordPress 6.7 and latest)

**Files:**
- Modify: `.github/workflows/bake.yml`, `e2e/bake/assert-bake.mjs`
- Create: `e2e/bake/assert-clear.mjs`

**Steps added after the existing bake, commit and second plan:**
1. **Menu refresh:**
   - Edit the seeded navigation post with `wp post update`, adding a link with an invented label.
   - Run `bake:plan --json` and assert that `part:header` is `bake` with `refreshMenus`.
   - Run `bake:clear local --dry-run`, then `--yes`.
   - Assert that `part:header` is skipped with the refresh reason, the others are cleared, and the manifest still has `part:header` in `pendingClear`.
   - Run `bake --accept-suggested --yes-to-safe --force`, commit, and assert the header file contains the new link.
   - Run `bake:clear local --yes` again and assert the header is cleared.
2. **An item edited again:** before the first clear, `wp post update` one baked template (`index`). Assert that it's skipped with `edited on the site since the bake` and stays in `pendingClear`.
3. **Site state** (`assert-clear.mjs`):
   - Each cleared template and part post is in the trash: `wp post list --post_status=trash` shows those exact IDs.
   - The Global Styles record holds the empty user record.
   - No other post changed. Compare a fingerprint of every other post type from the earlier fingerprint step, excluding the cleared IDs and the edited menu and template.
   - The final `bake:plan --json` has no item for the cleared keys. `openFlags` still lists the sidebar uploads flag from the file. `driftCount` counts only the skipped `index`.
4. **Strict theme review:** still 0/0.

- [ ] **Step 1: Write the changes.** Run `node --check` and prettier.
- [ ] **Step 2: Commit** `ci(bake): clear the baked database copies on wp-env`.
- [ ] **Step 3:** Push, then dispatch `gh workflow run bake.yml --ref feat/bake-clear`. Watch it and iterate until both cells pass. Fix root causes, and never loosen an assertion.

### Task 7: Read-only check on Jon's local site, then record

- [ ] **Step 1: Run the check.**
  - In `jonimms-theme`, add the temporary `local` environment used in phases 2 and 3. Stop if a `.stratawp-deploy.json` already exists.
  - Run `bake:clear local --dry-run`.
  - **Expected:** `Nothing to clear.`, because the jonimms theme has no `.stratawp-bake.json` yet. That shows the hook is safe on a theme that has never been baked.
  - Delete the temporary file and confirm `git status` matches before and after.
  - Run nothing that writes.
- [ ] **Step 2: Record.**
  - Add a short dated note to the spec's phase 4 section, covering the CI result, the local check and the rulings: trash, not delete; Styles reset; the PHP modified-time guard; menu refresh before clearing.
  - Add a dated entry to `.ai/PROJECT_RULES.md`.
  - Commit `docs: record bake phase 4`.
