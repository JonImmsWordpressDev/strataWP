---
description: Build a website in this theme from a brief, in ten ordered steps from an approved brief to a checked local site and a handoff note.
globs: .ai/site-brief.md, .ai/site-seed.sh, HANDOFF.md, theme.json, tokens/**/*, templates/**/*, parts/**/*, patterns/**/*
---

# Build the Site

Follow the ten steps in order. **Nothing is built until the person approves the brief in step 2**; that is the one planned stop.

Stop and ask as well before you install system tools, create any account, or change anything in an existing WordPress site beyond what the approved brief lists. `<slug>` below is this theme's folder name, which is also its text domain.

## 1. Onboard

Follow `.ai/ONBOARDING.md` if `.ai/agent-state.md` does not say `Done`, and do no more than it says. `ai:setup` asks a question unless you name your agent:

```bash
pnpm install
pnpm ai:setup --agents=<name>   # claude, cursor, copilot, gemini or windsurf
```

Another agent reads `AGENTS.md` by itself: give its own name, and only the theme type is recorded.

It worked when `.ai/agent-state.md` says `Done` and records the **Theme type**.

## 2. Brief

Fill in `.ai/site-brief.md` from what the person said. If the file is missing, create it with these eight `##` headings: Business and audience, Pages, Navigation, Brand, Tone, Content supplied, Placeholders, Out of scope.

- Do not invent facts such as prices, addresses, opening hours, reviews or staff names. List what you lack under Placeholders.
- Anything a theme cannot do is out of scope: online booking, payments outside WooCommerce, member logins, forms that send mail, newsletter sign-ups. Write it under Out of scope and say it to the person now. Do not build it as a plugin, a block or a script.
- On an existing local site, also list what will change there: the active theme, the front page, the header menu and any plugin.

Show the person the whole brief and ask them to approve it. Then wait. If they change something, update the file and show it again.

It worked when the person has said yes to the brief as it is written.

## 3. WordPress

Ask which they have, unless they already said.

**Docker.** If there is no `.wp-env.json`, create it:

```json
{ "themes": ["."], "config": { "WP_ENVIRONMENT_TYPE": "local" } }
```

```bash
npx @wordpress/env start
npx @wordpress/env run cli wp theme activate <slug>
npx @wordpress/env run cli wp rewrite structure '/%postname%/' --hard
```

`port is already allocated` means another site has the port. Choose free ports and export them in every shell you use from here on. `WP_BASE_URL` points the tests and screenshots at the same site:

```bash
export WP_ENV_PORT=8890 WP_ENV_TESTS_PORT=8891
export WP_BASE_URL=http://localhost:8890
```

**An existing local site** (Local, MAMP). Ask the person for the site folder, its URL and the command that runs WP-CLI on it. Link the theme, activate it with their command, and export the URL:

```bash
ln -s "$(pwd)" "<site folder>/wp-content/themes/<slug>"
export WP_BASE_URL=<site url>
```

Change only this theme and what the brief lists. Do not delete or edit their content, and do not change their permalinks without asking.

**Plugins the template needs**, with wp-env:

- Advanced: the companion content plugin is the folder `ls node_modules/@stratawp/cli/templates/plugins` prints. Add `"plugins": ["./node_modules/@stratawp/cli/templates/plugins/<that folder>"]` to `.wp-env.json`, then run `npx @wordpress/env start` again.
- Store: `npx @wordpress/env run cli wp plugin install woocommerce --activate`

On an existing site, copy the companion plugin folder into `wp-content/plugins` and activate it.

It worked when the site's home page loads in this theme.

## 4. Design tokens

Colors, type and spacing come first, so everything after uses them. Keep the preset slugs (`base`, `contrast`, `primary` and so on) and change their values: templates and patterns refer to the slugs.

If this theme has a `tokens/` folder, edit `tokens/*.json`, not the presets in `theme.json`, then:

```bash
pnpm stratawp tokens
pnpm stratawp tokens --check
```

If it has no `tokens/` folder, edit the presets under `settings` in `theme.json` directly.

Either way, write no hard-coded color in CSS, SCSS or markup. Use the `--wp--preset--color--*` custom properties in styles and the preset slugs in block markup.

A font is downloaded into the theme, never linked from a remote stylesheet:

```bash
pnpm stratawp fonts:add "Inter" --weights 400,700
```

It worked when `tokens --check` (or, without tokens, `pnpm review`) passes and no contrast warning is left.

## 5. Structure

`parts/` and `templates/` already hold a header, a footer and the common templates. Edit those. Create only what the brief needs and is missing:

```bash
pnpm stratawp part:new <name> --type=sidebar
pnpm stratawp template:new <name> --type=page
```

(`part:new` also takes `--type=header`, `footer`, `content` or `custom`.)

The parts point at patterns in `patterns/` (`header-default.php`, `footer-default.php`). Replace their sample text there: the footer ships with a made-up company name and `#` links.

It worked when the header and footer on the site show this business and no sample text or dead link.

## 6. Page layouts

One pattern per page section, and one pattern per page that holds that page's blocks. Reuse and edit the patterns the theme ships before writing new ones.

```bash
pnpm stratawp pattern:new <name> --category <slug>
```

- Native blocks. `wp:html` only when no block can do it.
- Section dividers are PHP comments (`<?php /* Hero */ ?>`), never bare HTML comments between blocks.
- Every string is translatable (`esc_html_e()` with the theme's text domain).
- One `<h1>` per page. The front page's pattern starts with it. Other pages get theirs from the page title, so their patterns start at `<h2>`.
- A page pattern you will use in step 8 holds real blocks, not a `wp:pattern` reference to another pattern.
- Images are files in the theme. Label every placeholder image and text as a placeholder.

WordPress caches the list of pattern files, so after adding one run `wp eval 'wp_get_theme()->delete_pattern_cache();'` through your WP-CLI command. See `.ai/skills/gutenberg-blocks/SKILL.md` for the block rules.

It worked when every page and section in the brief has a pattern.

## 7. Custom blocks, only when needed

Write a block only when no core block or pattern can do the job. Most sites need none. An out-of-scope feature is not a reason for one.

```bash
pnpm stratawp block:new <name>
```

The block is dynamic (`render.php`) by default. See `.ai/skills/gutenberg-blocks/SKILL.md`.

It worked when `pnpm build` passes and the block inserts without a recovery prompt, or when you needed no block.

## 8. Content

Pages, the front page setting and the menu live in the database. Create them with WP-CLI from a script in the theme, `.ai/site-seed.sh`, so the site can be rebuilt. **Every command that changes the database goes into that file**, including any you run later.

Start from this, with one `page` line for each page in the brief and one link for each menu item:

```sh
#!/usr/bin/env sh
# Rebuilds the site's content. Run from the theme folder. Creates only what is missing.
set -eu

# For an existing local site, put the person's WP-CLI command here.
wpc() { npx @wordpress/env run cli wp "$@"; }

# page <url-slug> <title> <pattern>: a published page filled with a theme pattern's blocks.
page() {
  [ -z "$(wpc post list --post_type=page --name="$1" --format=ids)" ] || return 0
  content="$(wpc eval "echo WP_Block_Patterns_Registry::get_instance()->get_registered('<slug>/$3')['content'];")"
  [ -n "$content" ] || { echo "No pattern <slug>/$3" >&2; exit 1; }
  wpc post create --user=1 --post_type=page --post_status=publish \
    --post_name="$1" --post_title="$2" --post_content="$content"
}

wpc theme activate <slug>
wpc eval 'wp_get_theme()->delete_pattern_cache();'

page home 'Home' page-home
page about 'About' page-about

wpc option update show_on_front page
wpc option update page_on_front "$(wpc post list --post_type=page --name=home --format=ids)"

# The header's navigation block shows the newest published menu.
if [ -z "$(wpc post list --post_type=wp_navigation --name=main --format=ids)" ]; then
  wpc post create --user=1 --post_type=wp_navigation --post_status=publish --post_name=main --post_title=Main \
    --post_content='<!-- wp:navigation-link {"label":"Home","url":"/","kind":"custom"} /--><!-- wp:navigation-link {"label":"About","url":"/about/","kind":"custom"} /-->'
fi
```

```bash
sh .ai/site-seed.sh
```

- On an existing site, run `post list --post_type=page` first. If a slug is taken, ask before you use another or change theirs.
- The script skips pages that exist. After changing a pattern you made a page from, update that page with `post update <id>` and the new content, or delete your own page and run the script again. Never overwrite text the person has edited.

It worked when each page in the brief opens at its URL, the menu lists them, and a second run of the script creates nothing.

## 9. Check

```bash
pnpm build
pnpm review
pnpm lint:css
```

The tests in `e2e/smoke/` and `e2e/a11y/` still describe the sample site (its demo heading, a "Sample Page" link, `/?page_id=2`). Update them to the new pages and menu. Never delete or skip a test. Then run both suites:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
pnpm exec playwright test --config playwright.a11y.config.ts
```

Capture every page in the brief at desktop and phone widths:

```bash
pnpm exec stratawp-screenshots capture --routes=/,/about/ --widths=1280,390
```

Open each PNG in `.stratawp/screenshots/` and look at it: layout, spacing, sample text left over, menu on the phone width. Fix what is wrong and run the checks again. `.ai/skills/theme-review/SKILL.md` and `.ai/skills/visual-checks/SKILL.md` have the detail.

It worked when the build passes, `pnpm review` reports 0 errors, both test suites pass and you have looked at every screenshot. If a check cannot run, say so in the handoff; do not call it passed.

## 10. Hand off

Write `HANDOFF.md` in the theme's root folder:

- what was built: pages, menu, patterns, design choices;
- how to start the site and rebuild its content (`npx @wordpress/env start`, `sh .ai/site-seed.sh`, any ports);
- every placeholder still to replace, and where it is;
- what is out of scope;
- the result of each check, as run, and anything you could not do;
- the person's next step:

```bash
pnpm stratawp deploy:setup
```

Do not deploy, even if the person says yes. Deploying is theirs to run.

It worked when someone who was not here can start the site from `HANDOFF.md` alone. Tell the person where it is, what is still placeholder and what was left out.

## Do not

- Register post types or taxonomies in the theme.
- Load remote scripts, styles, fonts or images.
- Hard-code colors.
- Silence a check: no `review.ignore` or `review.rules` changes, no `stylelint-disable`, no skipped or deleted tests.
- Edit `vendor/stratawp/core/` or `dist/`.
- Deploy.
