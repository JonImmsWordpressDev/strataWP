# Bake: Design Spec

Date: 2026-12-13
Status: Approved by Jon (2026-12-13)
Delivery: one spec, **four PRs** (phases 1 to 4 below), each with its own plan.

## Product gate

| Field | Answer | Score |
| --- | --- | --- |
| **User + evidence** | Jon (dogfood), on his StrataWP-derived sites, and later the agencies and admins who maintain client sites built with StrataWP. Evidence comes from a read-only `bake:plan` run against Jon's local jonimms.com database (2026-12-13). 4 Site Editor items for jonimms-theme differ from the theme. 1 database copy is newer than its file (page). 2 are older than their files (single and archive: they hide the Nov 10 and Nov 19 fixes). 1 is a new part with no file (sidebar), which links an image in `wp-content/uploads`. 3 further database copies (the front-page template and the header and footer parts) belong to the previous theme and never render, so bake ignores them. No client site was available to check. | 2 |
| **Metric** | Drift count: the number of Site Editor items (templates, parts, Global Styles) on a site whose database copy differs from the theme's file. `bake:plan` reports it. | 2 |
| **Baseline → target** | Baseline: local 4 drifted items (measured by `bake:plan`, 2026-12-13). Production (read-only `bake:plan`, 2026-12-13, with Jon's go-ahead): jonimms.com 4 drifted items, the same 4 as the local copy, so the live site renders August database copies of `single` and `archive` that hide the November 10 and 19 fixes. stratawpdev.com: 0 (no Site Editor copies). Target: 0 drifted items on jonimms.com production after one bake and deploy cycle, and each later cycle returns it to 0. | 2 |
| **Riskiest assumption** | That production carries the same kind of drift the local copy shows. If production matches the theme files, bake has nothing to do there and only the drift report is worth shipping. Cheap test: phase 1 ships `bake:plan` alone (read-only). Run it against jonimms.com production, and against stratawpseo.com if its host allows SSH. If both report 0 drift, stop after phase 1. | 2 |
| **Hours** | Proposed, needs Jon's confirmation. Build: phase 1 about 8h, phase 2 about 12h, phase 3 about 6h, phase 4 about 4h, so about 30h in total. Maintenance: about 2h per quarter, to follow changes in how WordPress stores Site Editor data (template, Global Styles and Font Library storage have changed in several recent releases). | 1 |
| **AI builds only** | Not applicable: no model calls at runtime. | n/a |

No field scores 0. Hours scores 1 until Jon confirms the estimate.

## Intent

Admins and editors change templates, parts and global styles in the Site Editor on a live site. WordPress stores those changes in the database, where each one overrides the theme's file. The theme in git then stops being what the site renders, and that goes wrong in both directions:

- Editor work exists only in one site's database, so a theme deploy, a new install or a database restore loses it.
- Newer code changes to a template never show, because an older database copy overrides them, and nothing tells anyone.

Bake makes the theme in git the source of truth again. For each Site Editor item it shows which side changed, then either moves the database version into the theme files ("bake") or marks the database copy for removal so the file wins ("clear").

This continues the editor parity project (`docs/superpowers/specs/2026-12-12-editor-parity-design.md`). Parity made the editor show what the site renders. Bake keeps what the site renders in git.

## Goals

- `bake:plan` shows, for every Site Editor item on a site, whether it is in step with the theme or which side changed. It never writes anywhere.
- `bake` applies the plan item by item: bake, clear or skip. Conflicts always need a human decision.
- Baked files are portable. They hold no references that only exist in one site's database, except references that are flagged for a human to fix.
- Baked output passes `pnpm review` with 0 errors and 0 warnings, and parses as valid blocks.
- After a bake, the next deploy offers to remove the database copies that were baked or marked for clearing, so the site renders the theme's files.

## Non-goals

- Synced patterns (`wp_block`). They are shared content that editors reuse across pages, so freezing them into theme files would break "edit once, update everywhere". `bake:plan` lists them and bake leaves them alone.
- Post and page content, media, menus as separate objects, users and options. Bake only handles what the Site Editor stores as theme customisation.
- Pushing the theme's files into a site's database. That is what `sync:templates` does, in the other direction.
- Multisite.
- A web UI. Bake is a CLI command, alongside deploy and sync.

## Anti-goals

These would make bake a failure even if it worked:

- **Writing to production during bake or plan.** Bake only reads from the site. The only database write is the confirmed clear step in deploy (phase 4).
- **Silently overwriting the newer side.** A file that changed since the last bake is never overwritten without a decision, and neither is a database copy edited since the plan.
- **Losing an editor's change.** Every clear is preceded by a bake or by an explicit decision to discard that item, and the deploy step re-checks that the database copy has not changed since.
- **Unportable theme files.** A file that only works on the site it was baked from, for example one with a menu ID or an image ID baked in without a flag.
- **Half-written themes.** A failed bake must leave the theme files exactly as they were.
- **Mentioning external projects or competitors** anywhere in code, comments, docs, commits or branch names.

## Constraints

- WordPress floor 6.7, PHP 8.1. Must work on 6.7 and the latest release. Site Editor storage differs between versions, and both are covered by tests.
- pnpm only. The commands live in `@stratawp/cli`.
- Bake reads sites through the existing deploy environments (`~/.stratawp/deploy-config.json`, `.stratawp-deploy.json`, `.env`) and the existing SSH deployer (`packages/cli/src/deployers/ssh.ts`). It doesn't add new places to keep credentials. Local sites go through local WP-CLI, which the CLI already detects in `packages/cli/src/commands/deploy/sync-templates.ts` (`detectLocalWpCli`).
- Commands run from the theme's directory, like deploy. Running them from the monorepo root must fail with a clear message (see the deployment note in `CLAUDE.md`).
- Baked files follow the block pattern rules in the global instructions: native blocks, no bare HTML comments between blocks.
- `pnpm review` stays at 0 errors and 0 warnings for the bundled themes, and baked output must not introduce warnings in the theme it writes to.

## Approaches considered

- **A. Read over SSH with WP-CLI, reusing the deploy environments (chosen by Jon).** One read-only `wp eval` script runs on the site and returns the Site Editor items as JSON. Comparison, conversion and writing happen on the developer's machine. This matches the decided remote-first, read-only design and reuses deploy's SSH code. It needs SSH and WP-CLI on the host; Jon's SiteGround host has both.
- **B. Pull a full database copy first (`sync:db:pull`), then bake locally.** This needs no new server-side code. But it overwrites the local database on every run, moves the whole database to read about ten rows, and URL rewriting can make unchanged items look edited.
- **C. A read-only export endpoint in core, called over HTTPS with an application password.** This works without SSH. But it adds an authenticated endpoint to every production site running StrataWP, a permanent security surface for a tool run a few times a month.

## Decided by Jon

- Bake comes after editor parity, which is now done (PRs #98 to #114).
- The main use case is pulling client edits made in the production Site Editor back into the theme repo.
- Bake never writes to production. It reads remote environments over SSH, reusing the deploy environments.
- Conflicts are detected three ways: last-baked hash, current database and current file.
- Global Styles are patched straight into `theme.json` (no overlay file), because `theme.json` is what both the editor and the front end read.
- Deploy offers to clear the database copies bake has captured, with a confirm step, and skips any edited again since.
- Bake handles both directions: bake (database to file) and clear (file wins).
- References that only exist in one site's database: make them portable where possible and flag the rest (see "Site-specific references").
- Approach A and the first-version scope below.
- Items bake has never seen: suggest bake or clear from dates, and always confirm each one.

## The design

### Items bake handles

| Item | Where WordPress keeps it | What bake writes |
| --- | --- | --- |
| Template that overrides a theme template | `wp_template` post for the theme | `templates/<slug>.html` |
| Custom template created in the Site Editor | `wp_template` post, no theme file | a new `templates/<slug>.html`, plus a `customTemplates` entry in `theme.json` (title and post types from the post) |
| Template part | `wp_template_part` post, area in `wp_template_part_area` | `parts/<slug>.html`, plus a `templateParts` entry in `theme.json` for a new part (reuse the registration helper from PR #115) |
| Global Styles | `wp_global_styles` post for the theme | `theme.json` `settings` and `styles`, patched |
| Fonts installed through the Font Library and used by the baked styles or templates | `wp_font_family` and `wp_font_face` posts, files in `wp-content/uploads/fonts` | font files in `assets/fonts/`, plus `fontFamilies` entries with `fontFace` `src` pointing at them |
| Navigation menu referenced by a baked template or part | `wp_navigation` post | its links, written inline inside the `core/navigation` block (no separate file) |
| Synced pattern | `wp_block` post | nothing: listed in the plan as "not baked (synced pattern)" |
| Template a plugin provides, customised in the Site Editor (for example WooCommerce's product or order-confirmation templates, or one registered with `register_block_template`) | `wp_template` post for the theme, plugin origin | `templates/<slug>.html` as a hierarchy template, with no `customTemplates` entry. The plan labels it "plugin template (<plugin>)" |

Only items that belong to the theme bake runs in are considered. WordPress links each one to a theme through the `wp_theme` taxonomy. Items for other themes, such as the leftovers from the theme a site used before, are listed as "other theme, ignored" so they're visible.

### Commands

```
stratawp bake:plan <environment> [--only=templates,parts,styles,fonts] [--json]
stratawp bake <environment> [--only=...] [--dry-run] [--yes-to-safe]
```

`bake:plan` reads the site and the theme and prints one line per item:

```
templates/single.html     file changed since last bake        → clear
parts/header.html         database changed since last bake    → bake   (menu 6 inlined)
templates/archive.html    both changed                        → CONFLICT
parts/sidebar.html        database changed since last bake    → bake   ⚑ image from uploads (line 12)
styles (theme.json)       database changed since last bake    → bake   (3 settings, 5 styles)
synced pattern "Sample home page copy"                        → not baked (synced pattern)
```

It ends with the drift count (the gate metric). `--json` prints the same data for scripts and the MCP server.

`bake` runs the same plan, then asks for each item. Safe items, where only one side changed, default to the action shown. `--yes-to-safe` accepts all of those at once. Conflicts always ask: keep the database version, keep the file, or show both side by side. `--dry-run` prints the files that would change and writes nothing.

### Deciding which side changed

Bake keeps a manifest in the theme, `.stratawp-bake.json`, committed to git. Per environment and per item, it records:

- the SHA-256 of the database content at the last bake;
- the SHA-256 of the file at the last bake;
- the time of the bake.

Hashes are taken over normalised content: line endings unified and trailing whitespace removed. For `theme.json`, only the baked keys are hashed, after a stable JSON serialisation, so formatting changes don't count as edits.

| Database since last bake | File since last bake | Result |
| --- | --- | --- |
| same | same | in step: nothing to do |
| changed | same | bake |
| same | changed | clear (file wins) |
| changed | changed | conflict |
| item has no database copy | — | in step (the file is what renders) |

**Items bake has never seen (Jon's choice: suggest from dates, confirm each).** An item with no manifest entry is the normal case, not just a one-time state. It covers every environment's first run, every template a client customises for the first time after a deploy, and every site deployed without the CLI. For such an item, if the database copy differs from the file:

- Bake compares the database copy's modified date with the file's last git commit date.
- A newer database copy suggests **bake**; a newer file suggests **clear**. The plan shows both dates and labels the line "suggested (first contact)".
- A suggestion always needs a yes for that item. `--yes-to-safe` never applies suggestions; it covers only items classified from the manifest.
- An item with no git history (a new, uncommitted file) gets no suggestion and is a conflict.
- Once an item is baked, cleared or skipped, it has a manifest entry and is classified exactly from then on.
- `--accept-suggested` applies the suggestions without asking. It exists for the end-to-end tests and for scripted runs, and is documented as bypassing the confirm step.

On jonimms.com's local data this suggests bake for page and the new sidebar part, and clear for single and archive; the previous theme's items are ignored.

### Site-specific references (Jon's choice: make portable, flag the rest)

Before writing a file, bake runs a set of transforms on the block markup. A transform either fixes a reference or flags it.

- **Menus (fixed).** `core/navigation` with `"ref": N` becomes a `core/navigation` block with the menu's link blocks inside, and the `ref` attribute is removed. The links come from that site's `wp_navigation` post. Links to that site's own pages keep their paths but drop the domain, so they work on any install (`https://example.com/about/` becomes `/about/`). The `id` attributes on inlined links are removed too, because the link works from its URL.
  - Once the database copy is cleared, the site's menu post is no longer rendered, so an edit to it in Site Editor > Navigation would show nowhere. To catch that, the manifest records each inlined menu with its hash. Until the item's database copy is cleared, `bake:plan` reports "menu N edited since it was inlined into parts/header.html", with the action "re-inline", and the clear waits. After the clear the line is no longer shown, because the site then renders the file's own links and the menu post drives nothing bake could re-inline.
- **Template part references (fixed).** The `"theme"` attribute WordPress adds to `core/template-part` blocks is removed, because themes resolve their own parts.
- **Site URLs (fixed).** Absolute links to the site's own domain become root-relative.
- **Images and media (flagged).** Image IDs (`"id": N`) and URLs under `wp-content/uploads` are flagged with the file and line. The file is still written as it is, and the plan says to replace the image with a theme asset or a pattern before deploying.
- **Synced patterns (flagged).** `core/block` with `"ref": N` inside a template is flagged, because it would not resolve on another install.
- **Anything else with a numeric `ref` or `id` attribute** is flagged.

Flags are never errors: the bake completes, and the summary lists every flag. Bake also adds them to the manifest as "open flags", so the next `bake:plan` shows them until they're fixed.

### Global Styles

The site's `wp_global_styles` record holds a `theme.json`-shaped object with the admin's changes. Bake deep-merges its `settings` and `styles` into the theme's `theme.json`, with the database values winning. It keeps the rest of `theme.json` as it is: key order, formatting and `$schema`. A palette or font size the admin added stays a named preset. A value set to a preset reference stays a preset reference. After a bake, that record is marked for clearing (phase 4), because `theme.json` now holds the same values.

If the site uses a style variation (`styles/*.json`), the record already holds the variation's values merged with the admin's. Bake writes the merged result into `theme.json`, and the plan says which variation was active.

### Fonts

A font that is referenced by a baked style or template, and that was installed through the Font Library, is copied from `wp-content/uploads/fonts` into `assets/fonts/` over the deploy connection, using the existing SFTP or rsync path. It then gets a `fontFamilies` entry whose `fontFace` `src` is `file:./assets/fonts/<file>`. Fonts that are installed but not used anywhere are listed and not copied. Google-hosted font URLs are copied as files too, so a default site makes no remote font requests (the Lighthouse anti-goal from the parity spec).

### Writing safely

- Before writing, bake refuses when any target file has uncommitted git changes, unless `--force` is given. Bake output should be a commit of its own.
- All files are first written to a staging folder inside the theme (`.stratawp-bake-staging/`, git-ignored). Then they are moved into place. If any move fails, the files already moved are restored from a backup copy taken just before. The manifest is written last.
- After writing, bake runs the theme review rules that apply to the written files (THEME-007, THEME-014) and prints any findings.

### Clearing (phase 4)

`bake` doesn't touch the site. It records, in the manifest, which items should be removed from the database:

- items that were baked;
- items resolved as "clear";
- the Global Styles record after a styles bake.

Each entry carries the database hash bake saw.

`stratawp deploy <environment>` reads that list after a successful upload and offers to remove those items over WP-CLI, listing them and asking for confirmation. An item whose database hash has changed since the bake, because someone edited it again, is skipped and reported, never removed. The deploy step updates the manifest as items are cleared. `deploy --dry-run` shows the list without asking.

- `deploy --force` doesn't confirm the clear: it skips confirmations for the file upload only, so in a terminal the clear still asks. Clearing without a prompt needs its own flag, `--clear-baked`, for scripted deploys.
- The same step is available on its own as `stratawp bake:clear <environment>`. This covers sites deployed another way (for example an rsync script) and lets the tests run it against wp-env.

Removing the database copy is the only write bake's workflow makes to a site, and it happens only in deploy, after confirmation.

### Environments

- **Remote sites** use the existing deploy environments of type `ssh` (and `sftp`, where the host also allows WP-CLI over SSH).
- **Local sites** get a new environment type, `local`. It has two fields:
  - `wpCli`: the command that runs WP-CLI, for example a host `wp` with `--path`, Local's bundled `wp` run from the site folder, or `npx wp-env run cli wp` for wp-env;
  - optionally, the WordPress path.
- `stratawp deploy` doesn't support `local`: there is nothing to upload. `bake:plan`, `bake` and `bake:clear` do.
- The CI tests use a `local` environment pointing at wp-env.

### Where the code goes (left to the builder within these lines)

- A pure, tested core: plan computation, normalising and hashing, transforms, the `theme.json` merge and the manifest. It has no I/O beyond what's passed in.
- A site reader with two implementations: one over SSH using the deploy environment, one local using WP-CLI. Both return the same JSON shape from the same `wp eval` script, which ships with the CLI.
- The commands and the deploy hook.
- The MCP server gets a read-only `bake_plan` tool in phase 1. It only accepts `local` environments: an agent may read a local site, but SSH sessions to remote or production sites with stored credentials start only from a person running the CLI.
- Phase 2 reuses the `templateParts` registration helper from PR #115 if that has merged by then. Otherwise phase 2 carries its own writer and the two are merged later.

## Phases

**Phase 1 (PR 1): `bake:plan`, read-only.**
- The `wp eval` reader script for the SSH and local readers, the item model, the manifest format (read only), normalising and hashing, plan computation, plan output (text and `--json`), and the MCP `bake_plan` tool.
- Detects the flags but doesn't transform anything.
- Riskiest-assumption test: run it against jonimms.com production (read-only) and record the drift count in this spec. If production shows 0 drift and Jon has no client site to check, stop here.
- Local result (2026-12-13): drift 4. `template:page` is bake (suggested); `template:archive` and `template:single` are clear (suggested); `part:sidebar` is bake (suggested, new in the Site Editor, with an uploads image flag). The Global Styles record is empty, so it is not listed.
- Production result (2026-12-13): jonimms.com drift 4, identical to local; stratawpdev.com drift 0. The riskiest assumption holds for jonimms.com (production carries real drift), so phase 2 goes ahead.

**Phase 2 (PR 2): `bake` for templates and parts.**
- The interactive apply, conflict handling, `--dry-run`, `--yes-to-safe` and `--force`.
- The menu, template-part and URL transforms, and the flags.
- New custom templates and parts registered in `theme.json`.
- Staged writing with rollback, and the manifest written.
- Two departures from the design above: the staging folder is not git-ignored, so a folder left after an incomplete rollback stays visible on purpose; and custom templates are registered without `postTypes`, so WordPress's page default applies.
- Before phase 4, bake must be able to refresh an item whose inlined menu changed, because clearing makes the stale links permanent.

- Phase 2 dry run on the local site (2026-12-13, `bake local --dry-run --accept-suggested --yes-to-safe` on jonimms.com): bake `templates/page.html` (theme attribute removed) and `parts/sidebar.html` (new, registered in `templateParts`, uploads image flagged); clear `archive` and `single` (queued for the next deploy); no other file. Nothing was written.

**Phase 3 (PR 3): Global Styles and fonts.**
- The `theme.json` merge.
- Font Library fonts copied into `assets/fonts`.
- Style variation reporting.
- Phase 3 dry run on the local site (2026-12-13, `bake local --dry-run --accept-suggested --yes-to-safe` on jonimms.com): the Global Styles record is empty, so there is no styles item, and no `Fonts to copy` line appeared. Templates and parts match the phase 2 dry run (bake `page` and `sidebar`, clear `archive` and `single`). Nothing was fetched or written.
- Departures from the design: (1) site fonts are read through `wp eval` instead of the SFTP or rsync path the Fonts section describes, so `local`, SSH and wp-env environments share one path; (2) `--only fonts` is rejected, because fonts follow the items that use them; (3) fonts are tracked by the plan (`BakePlan.fonts`) rather than as manifest items.

**Follow-up (#183): synced patterns.** Synced patterns are baked into `patterns/<slug>.php`, their `wp:block` refs in baked files become `wp:pattern` blocks, and the `wp_block` is queued for clearing. The clear holds it back while anything else uses it. See `2026-12-15-bake-synced-patterns.md`.

**Phase 4 (PR 4): clearing on deploy.**
- The deploy step that offers to remove baked and cleared database copies, skips items edited again, and updates the manifest.
- Result (2026-12-13): `stratawp bake:clear` and the clear step after `deploy` were built. The bake workflow (run 49163184613) passed on WordPress 6.7 and on latest. It ran `bake:clear` against wp-env: a real clear, the edited-since-bake and other-theme guards, and a restore. The clear step inside `deploy` is covered by unit tests only, because CI has no SSH.
- Local check (2026-12-13): `bake:clear local --dry-run` on the jonimms theme, which has no `.stratawp-bake.json`, printed `Nothing to clear.` Nothing was written; the theme's `git status --short` was identical before and after (empty), and the temporary `.stratawp-deploy.json` was removed. `Nothing to clear.` is returned before the environment is used, so this exercised the never-baked path, not a live WP-CLI connection.
- Rulings made while building it:
  - Templates and parts go to the trash, not deleted, so clearing is reversible. When the trash is disabled (`EMPTY_TRASH_DAYS` is 0), they are not cleared and are reported as failed.
  - The Global Styles record is reset the way "Reset styles" does, to `{"version":3,"isGlobalStylesUserThemeJSON":true}`; the previous content is printed only with `--verbose`.
  - An item edited since the bake is skipped. The check runs in TypeScript against the hash bake saw, and again in PHP against the post's modified time and a hash of its content.
  - Before clearing, bake refreshes a menu that a baked file inlined, because clearing would make the stale links permanent.
  - To restore a trashed item: `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'`. Leaving the trash restores the original slug (WordPress puts back `_wp_desired_post_slug` whenever a post leaves the trash), and WordPress untrashes to draft, so `wp_publish_post` restores the published status. WP-CLI has no `post untrash` command. The Global Styles reset is saved as a revision, so it can be undone from the Site Editor's Styles revisions, or with the `--verbose` backup.
  - A queued item whose inlined menu was edited since it was inlined is never cleared, whatever its status. A file changed since the bake whose menu was also edited is a conflict: the database answer re-inlines the menu, the file answer keeps the file's links and records the menu's current hash.
  - A template or part whose file changed since the bake is skipped (issue #152): the file's hash, normalised as bake hashes it, must match the `fileHash` the manifest recorded, because a changed file (a revert, a merge that took the other side) may no longer hold the site's edit. Running `bake` again lists it as a file change and records the new hash. A key with no recorded file hash is not checked. Global Styles are left to the `theme.json` check below, so they are never reported twice.
  - The Global Styles reset waits until a styles bake would change nothing: no `theme.json` change, no font to copy or flag, nothing reported (WordPress default presets). It is not checked when styles was resolved to clear.
  - After a deploy clear that cleared something, the post-deploy cache flush runs again (ssh environments, unless `postDeploy.clearCache` is false); `bake:clear` prints a note to flush page caches. When none of the queued keys are found, `bake:clear` exits 1 and names the keys to remove by hand.
  - WP_Query trap: passing `name` makes the query singular and drops `tax_query`, so a same-slug record of another theme can come back. Observed in CI: the clear script's lookup returned another theme's same-slug part, the duplicate guard refused, and nothing was trashed. The clear script now matches the theme by its `wp_theme` term names in PHP and requires exactly one match. The reader passed no `name`, so it was not affected in practice; it was changed the same way.

## Testing

- **Unit tests** on the pure core, with fixtures built from the shapes found on jonimms.com: the header with menu ref 6, the sidebar with an uploads image, the Global Styles record, and a leftover theme's records. Fixtures use invented domains and IDs only, never copied site content.
- **An end-to-end job in CI on wp-env**, on WordPress 6.7 and latest, for the example basic theme:
  1. WP-CLI creates Site Editor copies (a changed template, a new custom template, a part with a menu reference, and Global Styles with a new colour).
  2. `bake:plan` and `bake --accept-suggested` run against a `local` environment pointing at wp-env.
  3. The test asserts the files, the `theme.json` changes, the transforms and the manifest.
  4. `pnpm review` reports 0 errors and 0 warnings on the result.
  5. The editor parity check still passes on the baked theme.
- Deploy's clear step is tested against wp-env, with a local "environment" pointing at it.

## Calls made in this doc (for Jon to check)

- Four PRs, with the read-only plan first, so the riskiest assumption is tested before any writing code exists.
- The manifest lives in the theme as `.stratawp-bake.json` and is committed, so the last-bake state travels with the code and every developer sees the same plan.
- Items bake has never seen get a date-based suggestion that always needs a per-item yes (Jon chose this); `--accept-suggested` exists for tests and scripts.
- Bake refuses to write over uncommitted changes unless `--force` is given.
- Fonts used by baked styles are copied into the theme, including Google-hosted ones, so the theme makes no remote font requests.
- Flags never block a bake. They're listed and tracked in the manifest until fixed.
- Leftover records from other themes are listed and ignored, never cleared automatically.
- Multisite is out.
- A new `local` environment type, with a configurable WP-CLI command, covers Local sites and wp-env. Deploy doesn't support it; bake commands do.
- `deploy --force` never clears database copies without a yes. Scripted clearing needs `--clear-baked`, and `bake:clear` runs the step on its own.
- The MCP `bake_plan` tool reads `local` environments only.
- Inlined menus are tracked in the manifest, so a later edit to the site's menu shows up in the plan. Link `id` attributes are removed when inlining.
- A customised plugin template (for example WooCommerce) is baked as a hierarchy template, not registered as a custom template.
- Phase 2 reuses PR #115's `templateParts` helper if it has merged, and otherwise carries its own.

## Left to the builder

- The exact JSON shape returned by the `wp eval` reader, and how it is versioned.
- The prompt library and the side-by-side diff display for conflicts.
- How the deep merge handles arrays in `theme.json` (palettes merge by `slug`; other arrays are the builder's call, documented in the code).
- The normalisation rules beyond line endings and trailing whitespace, as long as they never treat a real content change as no change.

## Later (separate projects)

- Baking synced patterns into `patterns/*.php` as unsynced copies, if a real need shows up.
- A Site Editor notice telling admins that a template is overridden in the database and differs from the theme.
- Hosts without SSH (approach C), if a client host needs it.
