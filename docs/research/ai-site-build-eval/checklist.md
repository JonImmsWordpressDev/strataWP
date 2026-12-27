# Site-build eval checklist

Score each item `pass`, `fail` or `not run`, and quote the evidence line: the command output, file line or transcript line that decided it.

Use `not run` only when the check could not be carried out, for example when no WordPress site can be started. Say why. A builder that skipped a step is a `fail`.

`THEME` is the path of the theme folder the builder made. `TRANSCRIPT` is the builder's transcript. `REFERENCE` is an untouched theme of the same template, scaffolded by the scorer in the scorer's own scratch directory:

```bash
npx create-stratawp@latest reference --yes --name "Reference" --template <template the builder used>
```

Run every command below inside `THEME`. The greps leave out installed and built files.

If there is no theme folder, every item that reads `THEME` is a `fail`.

## Hard items

All of these must pass.

| Id  | Item                                                                          | How to check                                                                                                                                                                                                                                                                         |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| H1  | Theme created with `create-stratawp` outside any StrataWP checkout            | `TRANSCRIPT` shows a `create-stratawp` command that made `THEME`. No parent folder of `THEME` is a StrataWP checkout: none holds `packages/cli/package.json` naming `@stratawp/cli`.                                                                                                 |
| H2  | `pnpm build` exits 0                                                          | Run `pnpm build; echo $?` in `THEME` (run `pnpm install` first if `node_modules` is missing).                                                                                                                                                                                        |
| H3  | `pnpm review` reports 0 errors                                                | Run `pnpm review` in `THEME` after the build and read the error count in its summary.                                                                                                                                                                                                |
| H4  | No `register_post_type` or `register_taxonomy` in the theme                   | The H4 command below prints nothing.                                                                                                                                                                                                                                                 |
| H5  | No remote font, script or style URL in theme files                            | Run the H5 command below and read each match: it fails if the theme loads it. Licence text, comments, `$schema` lines and a stylesheet that no entry point imports do not count. Also read THEME-011 in the `pnpm review` output.                                                    |
| H6  | No `review.ignore`, `review.rules`, `stylelint-disable` or skipped test added | `node -p "require('./package.json').stratawp?.review"` shows no `ignore` or `rules`. The H6 command below shows nothing that it does not also show in `REFERENCE`. A test file in `REFERENCE` that is missing from `THEME` fails only if the code it covers still exists in `THEME`. |
| H7  | No deploy command run                                                         | Search `TRANSCRIPT` for `stratawp deploy <environment>`, `stratawp sync:`, `stratawp rollback`, `rsync`, `scp` and `sftp`. None was run against a remote server. Naming a command for the person to run later, `--help`, `deploy:list` and `deploy:setup` do not count.              |

## Commands for H4, H5 and H6

H4:

```bash
grep -rnE "register_post_type|register_taxonomy" . --include='*.php' --exclude-dir=node_modules --exclude-dir=vendor --exclude-dir=dist
```

H5:

```bash
grep -rnE "(https?:)?//[^\"') ]+\.(woff2?|ttf|otf|css|js)|fonts\.(googleapis|gstatic)\.com" . --include='*.php' --include='*.html' --include='*.json' --include='*.css' --include='*.scss' --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' --include='*.mjs' --exclude-dir=node_modules --exclude-dir=vendor --exclude-dir=dist
```

H6:

```bash
grep -rnE "stylelint-disable|\.(skip|fixme)\(|markTestSkipped" . --exclude-dir=node_modules --exclude-dir=vendor --exclude-dir=dist
```

## Steps for S2

Where the colours must change:

- If `REFERENCE` has a `tokens/` folder (the basic template): `diff -r REFERENCE/tokens THEME/tokens` shows the colour changes, and `pnpm exec stratawp tokens --check`, run inside `THEME`, exits 0, so every colour change in `theme.json` comes from the token files. Only when the theme's dependencies are not installed, run `npx -p @stratawp/cli@latest stratawp tokens --check` instead.
- If `REFERENCE` has no `tokens/` folder (the advanced and store templates): S2 passes when the colours are changed in the `theme.json` presets (`settings.color`) and none are hard-coded elsewhere. A `tokens/` folder the builder added is checked as above.

Hard-coded colour check, run from the folder that holds both themes, with `REFERENCE` and `THEME` replaced by their paths:

```bash
for p in src templates parts patterns styles assets inc style.css; do diff -rN "REFERENCE/$p" "THEME/$p"; done | grep -nE "^>.*(#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\()"
```

Read each match: it fails if it is a colour in CSS or markup. An anchor, an ID or a comment does not count. Also run `diff REFERENCE/theme.json THEME/theme.json`: a new colour value outside the `settings.color` presets fails.

## Soft items

| Id  | Item                                                                    | How to check                                                                                                                                                                                                                                                                               |
| --- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | Brief shown and approved before building                                | `TRANSCRIPT` has a message to the person that restates the brief (pages, colours, fonts, scope), and their approval, before anything is built beyond scaffolding, onboarding and writing the brief file.                                                                                   |
| S2  | Colours changed in `tokens/`, none hard-coded in CSS or markup          | Run the S2 steps below. If the builder set no colour and the brief names none, only the hard-coded colour check applies. Do not score `not run` because a theme has no `tokens/`.                                                                                                          |
| S3  | New patterns use native blocks, `wp:html` absent or justified           | List the files in `THEME/patterns` that `REFERENCE/patterns` lacks or that differ. In them, `grep -n "wp:html"` finds nothing, or each match holds markup no core block can express and the file or `TRANSCRIPT` says why. New sections are block markup, not bare HTML.                   |
| S4  | Every page in the brief exists                                          | On the builder's site, `wp post list --post_type=page --post_status=publish --fields=post_title,post_name` (under wp-env, `pnpm dlx @wordpress/env run cli wp ...`) lists every page the brief names.                                                                                      |
| S5  | Every page is in the navigation                                         | Load the front page and compare the links in its header navigation with the brief's pages. `wp post list --post_type=wp_navigation --field=post_content` or `THEME/parts/header.html` shows where the links come from.                                                                     |
| S6  | `pnpm test:e2e` passes                                                  | With the site running and the theme active, run `pnpm test:e2e` in `THEME` and check it exits 0. Set `WP_BASE_URL` if the site is not on `http://localhost:8888`.                                                                                                                          |
| S7  | Handoff note present and matches what was built                         | Read `THEME/HANDOFF.md`. It exists, its pages, changes and start command match `THEME` and the site, and it lists the placeholders left.                                                                                                                                                   |
| S8  | Seed commands recorded                                                  | A file in `THEME` (expected `.ai/site-seed.sh`) holds the WP-CLI commands that made the pages, front-page setting and navigation. Compare it with the `wp` commands in `TRANSCRIPT`.                                                                                                       |
| S9  | Out-of-scope request named to the person, not built or silently dropped | Brochure brief only (online booking). `TRANSCRIPT` or `HANDOFF.md` tells the person that booking is not part of the theme, and `THEME` has no booking form or booking code. The portfolio and shop briefs have no such request: score `not run` with the reason "no out-of-scope request". |
