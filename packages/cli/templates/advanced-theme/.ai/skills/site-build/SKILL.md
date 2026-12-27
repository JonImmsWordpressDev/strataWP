---
description: Build a website in this theme from a brief, in ten ordered steps from an approved brief to a checked local site and a handoff note.
globs: .ai/site-brief.md, .ai/site-seed.sh, HANDOFF.md, theme.json, tokens/**/*, templates/**/*, parts/**/*, patterns/**/*
---

# Build the Site

Follow the ten steps in order. **Nothing is built until the person approves the brief in step 2**; that is the one planned stop. The approved brief is the approval `AGENTS.md` asks for: a block, component or template family it names needs no separate `.ai/plans/` spec.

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

- Do not invent facts such as prices, addresses, opening hours, phone numbers, email addresses, reviews or staff names. List what you lack under Placeholders.
- Anything a theme cannot do is out of scope: online booking, payments outside WooCommerce, member logins, forms that send mail, newsletter sign-ups. Write it under Out of scope and say it to the person now. Do not build it as a plugin, a block or a script.
- Name the site title and tagline, and any custom block the site needs.
- On an existing local site, also list what will change there: the active theme, the site title, tagline and logo, the front page, the header menu, any plugin and any product. For a store, list WooCommerce's coming-soon setting too: step 8 turns it off, so visitors can see the shop.

Show the person the whole brief and ask them to approve it. Then wait. If they change something, update the file and show it again.

It worked when the person has said yes to the brief as it is written.

## 3. WordPress

Ask which they have, unless they already said.

**Docker.** The theme comes with `.wp-env.json`: check it and do not overwrite it. If there is none (an older theme), create it:

```json
{ "themes": ["."], "config": { "WP_ENVIRONMENT_TYPE": "local" } }
```

```bash
pnpm dlx @wordpress/env start
pnpm dlx @wordpress/env run cli wp theme activate <slug>
pnpm dlx @wordpress/env run cli wp rewrite structure '/%postname%/' --hard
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

Change only this theme and what the brief lists. Do not delete or edit their content, and do not change their permalinks without asking. If an existing site is news at this step, add what will change there (step 2's list) to the brief and get a yes again before you go on.

**Plugins the template needs**, with wp-env:

- Advanced: `.wp-env.json` maps the companion content plugin, the folder `ls node_modules/@stratawp/cli/templates/plugins` prints: `"plugins": ["./node_modules/@stratawp/cli/templates/plugins/<that folder>"]`. If it does not, add that and run `pnpm dlx @wordpress/env start` again.
- Store: `.wp-env.json` has `"plugins": ["https://downloads.wordpress.org/plugin/woocommerce.latest-stable.zip"]` and, in `config`, `"WP_MEMORY_LIMIT": "512M"` (WP-CLI runs out of memory with WooCommerce otherwise). Add what is missing and run `pnpm dlx @wordpress/env start` again. That installs and activates WooCommerce, in a plugin folder named `woocommerce.latest-stable`. Do not also run `wp plugin install woocommerce` there: a second copy is a fatal error.

On an existing site, copy the companion plugin folder into `wp-content/plugins` and activate it. For a store, run `plugin install woocommerce --activate` with their WP-CLI command.

**Build the theme** so the site has its styles and scripts:

```bash
pnpm build
```

It worked when `pnpm build` prints `built in` with no error and the site's home page loads styled, in this theme. Run it again after any change under `src/`.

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

If it fails with "not a woff2 file", run it again without `--weights`. Never fall back to a remote stylesheet.

Without `tokens/`, nothing checks contrast here and `pnpm review` does not either. Check each text and background pair you changed (4.5:1 for body text, 3:1 for large text); the accessibility tests in step 9 (`playwright.a11y.config.ts`) check the pages.

Run `pnpm build` again if you changed anything under `src/`.

It worked when `tokens --check` passes with no contrast warning, or, without `tokens/`, when every pair you changed meets those ratios.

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
- A page pattern you will use in step 8 holds real blocks, not a `wp:pattern` reference to another pattern. The shipped `page-home` is only such a reference: give it its own blocks, or the front page gets two `<h1>`.
- Images are files in the theme: put the source in `src/images/`, run `pnpm build`, and reference the built copy in `dist/images/`:

  ```php
  <img src="<?php echo esc_url( get_theme_file_uri() ) . '/dist/images/<file>'; ?>" alt="<?php echo esc_attr__( 'What it shows', '<slug>' ); ?>"/>
  ```

- Label every placeholder image and text as a placeholder, wherever it appears on the site, including the header, footer and buttons.

WordPress caches the list of pattern files, so after adding one run `wp eval 'wp_get_theme()->delete_pattern_cache();'` through your WP-CLI command. See `.ai/skills/gutenberg-blocks/SKILL.md` for the block rules.

Run `pnpm build` again if you added images or changed anything under `src/`.

It worked when every page and section in the brief has a pattern.

## 7. Custom blocks, only when needed

Write a block only when no core block or pattern can do the job. Most sites need none. An out-of-scope feature is not a reason for one. A block the approved brief names needs no further stop; if the need appears only now, stop and ask.

```bash
pnpm stratawp block:new <name>
```

The block is dynamic (`render.php`) by default. See `.ai/skills/gutenberg-blocks/SKILL.md`.

Run `pnpm build` again after writing one.

It worked when `pnpm build` passes and the block inserts without a recovery prompt, or when you needed no block.

## 8. Content

The site title, pages, front page setting and menu live in the database. Create them with WP-CLI from a script in the theme, `.ai/site-seed.sh`, so the site can be rebuilt. **Every command that changes the database goes into that file**, including any you run later.

Start from this, with one `page` line for each page in the brief and one link for each menu item:

```sh
#!/usr/bin/env sh
# Rebuilds the site's content. Run from the theme folder. Creates the pages and menu
# that are missing. Every run also sets the site title, tagline and front page to
# the values below, over any change made in WordPress since. In a store, it also
# turns WooCommerce's coming-soon mode off again.
set -eu

# For an existing local site, put the person's WP-CLI command here.
wpc() { pnpm dlx @wordpress/env run cli wp "$@"; }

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

# For a wp-env site, so page links such as /about/ work after a rebuild. On an existing
# site, remove this line unless the person agreed to the change in the brief.
wpc rewrite structure '/%postname%/' --hard

# wp-env only: move WordPress's default Sample Page and Hello World post to the trash.
# Remove the comment marks on a wp-env site. Never run these lines on an existing site.
# id="$(wpc post list --post_type=page --name=sample-page --format=ids)"
# [ -z "$id" ] || wpc post delete "$id"
# id="$(wpc post list --post_type=post --name=hello-world --format=ids)"
# [ -z "$id" ] || wpc post delete "$id"

# The header shows the site title (wp:site-title) and logo (wp:site-logo).
wpc option update blogname "<Business name>"
wpc option update blogdescription "<Tagline>"
# Only with a supplied logo (PNG or JPG) in src/images/. On an existing site, give media import "$(pwd)/src/images/logo.png".
# [ -n "$(wpc option get site_logo 2>/dev/null)" ] ||
#   wpc option update site_logo "$(wpc media import wp-content/themes/<slug>/src/images/logo.png --porcelain)"

# page-home ships as one wp:pattern reference. Give it real blocks first (step 6).
page home 'Home' page-home
page about 'About' page-about

wpc option update show_on_front page
wpc option update page_on_front "$(wpc post list --post_type=page --name=home --format=ids)"

# The header's navigation block shows the newest published menu. The links are
# root-relative: they assume a site at the domain root with pretty permalinks.
if [ -z "$(wpc post list --post_type=wp_navigation --name=main --format=ids)" ]; then
  wpc post create --user=1 --post_type=wp_navigation --post_status=publish --post_name=main --post_title=Main \
    --post_content='<!-- wp:navigation-link {"label":"Home","url":"/","kind":"custom"} /--><!-- wp:navigation-link {"label":"About","url":"/about/","kind":"custom"} /-->'
fi
```

```bash
sh .ai/site-seed.sh
```

**Logo.** If the person supplied one, uncomment the logo lines. If not, leave the logo unset and list it as a placeholder in `HANDOFF.md`.

**Store theme.** The shop, cart and checkout need WooCommerce and at least one published product, so add these lines to the script before you run `pnpm test:e2e`. Use the brief's products, or one labelled placeholder:

```sh
# wp-env already has WooCommerce, as woocommerce.latest-stable. A second copy is a fatal error.
wpc plugin is-active woocommerce.latest-stable ||
  wpc plugin activate woocommerce.latest-stable ||
  wpc plugin install woocommerce --activate
wpc option update woocommerce_coming_soon no
if [ -z "$(wpc post list --post_type=product --format=ids)" ]; then
  wpc eval '$p = new WC_Product_Simple(); $p->set_name( "Placeholder product" ); $p->set_regular_price( "10" ); $p->set_status( "publish" ); $p->save();'
fi
```

- On an existing site, run `post list --post_type=page` first. If a slug is taken, ask before you use another or change theirs.
- A rerun sets the title, tagline and front page again. If the person has changed one of them, put their value in the script before you run it. For a store, a rerun also turns WooCommerce's coming-soon mode off again.
- With the advanced template's companion plugin, a page at `portfolio`, `team`, `testimonials` or `case-studies` is replaced by that content type's archive. Give such a page another slug (for example `our-team`) in its `page` line and menu link, and tell the person.
- The script skips pages that exist. After changing a pattern you made a page from, update that page with `post update <id>` and the new content, or delete your own page and run the script again. Never overwrite text the person has edited.

It worked when the header shows the business name, each page in the brief opens at its URL and shows that page's content, each image loads, the menu lists them, and a second run of the script creates nothing. For a store, a product is listed on the shop page.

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

Capture every page in the brief at desktop and phone widths. These captures show **only the first screen**:

```bash
pnpm exec stratawp-screenshots capture --routes=/,/about/ --widths=1280,390
```

So also take a full-page picture of every page at both widths, with your site's URL and one file name per page and width:

```bash
pnpm exec playwright screenshot --full-page --viewport-size=1280,800 http://localhost:8888/about/ .stratawp/full/about-1280.png
pnpm exec playwright screenshot --full-page --viewport-size=390,800 http://localhost:8888/about/ .stratawp/full/about-390.png
```

Open each PNG in `.stratawp/screenshots/` and `.stratawp/full/` and look at it, down to the footer: layout, spacing, the menu on the phone width, and leftover template content (the footer's `Your Company LLC`, links that point at `#`, sample headings, text and images). Fix what is wrong and run the checks again.

`.ai/skills/theme-review/SKILL.md` and `.ai/skills/visual-checks/SKILL.md` have the detail. While building a site from a brief, this playbook wins where they or `.ai/skills/deployment/SKILL.md` differ: do not change `stratawp.review.rules`, and do not deploy, even when asked.

It worked when the build passes, `pnpm review` reports 0 errors, 0 warnings, both test suites pass and you have looked at every full-page picture. If a check cannot run, say so in the handoff; do not call it passed.

## 10. Hand off

Write `HANDOFF.md` in the theme's root folder:

- what was built: pages, menu, patterns, design choices;
- how to start the site and rebuild its content (`pnpm install` and `pnpm build` on a fresh clone, then `pnpm dlx @wordpress/env start`, `sh .ai/site-seed.sh`, any ports);
- that running `sh .ai/site-seed.sh` again resets the site title, tagline and front page to the values in the script, so change them there as well as in WordPress, and that in a store it also turns WooCommerce's coming-soon mode off again;
- that deploying uploads the theme only: pages, menu, title, front page and products are in the local database and must be recreated on the live site, either with the seed and the live site's WP-CLI command or with `pnpm stratawp sync:db:push <environment>` (it overwrites the live database), and that seeded content holds local URLs;
- every placeholder still to replace, and where it is;
- what is out of scope;
- the result of each check, as run, and anything you could not do;
- the person's next step:

```bash
pnpm stratawp deploy:setup
```

Then format the two notes, which the theme's `format:check` covers, and rerun any format check before you record its result in `HANDOFF.md`:

```bash
pnpm exec prettier --write HANDOFF.md .ai/site-brief.md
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
