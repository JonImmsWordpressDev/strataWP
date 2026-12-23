---
title: Getting started
description: Install the tools, create a StrataWP block theme with one command, link it to a local WordPress site and see your first change in the browser.
group: Start here
order: 1
---

This page takes you from an empty folder to a StrataWP theme running in WordPress. It is written for StrataWP 3.2.0.

## 1. Check your tools

You need these on your computer:

| Tool                   | Version                | Check with           |
| ---------------------- | ---------------------- | -------------------- |
| Node.js                | 22.12 or later         | `node -v`            |
| pnpm                   | 12 recommended         | `pnpm -v`            |
| PHP                    | 8.1 or later           | `php -v`             |
| A local WordPress site | WordPress 6.7 or later | Open it in a browser |

Run the checks in a terminal:

```bash
node -v
pnpm -v
```

You should see `v22.12.0` or higher, and `12.x.x`.

- **No Node.js, or an old one?** Install the LTS version from [nodejs.org](https://nodejs.org/), then open a new terminal.
- **No pnpm?** Run `npm install -g pnpm`. Themes install with pnpm 11 too, but `stratawp doctor` checks for 12.
- **No local WordPress?** [Local](https://localwp.com/) is the easiest choice and includes PHP. MAMP, [wp-env](https://developer.wordpress.org/block-editor/reference-guides/packages/packages-env/) and Docker also work.

[Composer](https://getcomposer.org/) is optional. A new theme runs without it, because StrataWP's PHP core ships inside the theme. You need Composer to update that core later (see [Packages](./packages.md#stratawpcore)).

## 2. Create a theme

Go to a folder where you keep projects. Do **not** use your WordPress `wp-content/themes` folder: StrataWP links the theme into WordPress for you.

```bash
mkdir -p ~/Projects
cd ~/Projects
npx create-stratawp@latest my-theme
```

It asks a few questions. If you are unsure, press Enter to take the suggested answer.

| Question                                     | What to pick                                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Theme name, slug, description, author        | Your theme's details. The slug is the folder name.                                                                         |
| Standard WordPress site or headless?         | **Standard WordPress site**. Headless is in beta, and is for a separate Next.js front end (see [Headless](./headless.md)). |
| Starting template                            | **Basic** for most sites. See [Which template?](#which-template) below.                                                    |
| CSS framework                                | Asked for the **Minimal** template only: UnoCSS, Tailwind or plain CSS.                                                    |
| Link this theme to a WordPress installation? | **Yes**, then pick your local site.                                                                                        |

It copies the template and installs the packages with `pnpm install`. If you have Composer, it runs `composer install` too. Then it offers to link the theme. You should see:

```text
✔ Theme created successfully!

✓ Linked theme to my-site
...
📦 Next steps:

  cd my-theme
  pnpm dev
```

### Create a theme without questions

Pass flags and `--yes` to skip the questions. `--yes` takes the defaults for anything you leave out, and does not link the theme to WordPress.

```bash
npx create-stratawp@latest my-theme --yes --name "My Theme" --template basic
```

Run `npx create-stratawp@latest --help` for every flag: `--name`, `--slug`, `--description`, `--author`, `--site-type`, `--template`, `--css`, `--skip-install` and `--yes`. Without `--author`, the theme's author is your `git config user.name`, or `Your Name` if git has none.

With `--skip-install`, nothing is installed. The next steps then list `pnpm install`, and `composer install` for the templates that use StrataWP core.

### Which template?

| Template     | Pick it when                                                  | What you get                                                                                                                                                                                                                                                                            |
| ------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **basic**    | You want a general site or blog. The best place to start.     | 9 templates, about 50 patterns, light and dark sections, design tokens, unit tests, 2 example blocks                                                                                                                                                                                    |
| **advanced** | You want portfolio, team, testimonial and case-study content. | 9 templates and 5 example blocks, including an Interactivity API example. The content types come from the `strata-advanced-content` plugin, which the installer offers to copy into your site.                                                                                          |
| **store**    | You run WooCommerce.                                          | 13 templates, including shop, product, cart and checkout, plus product blocks                                                                                                                                                                                                           |
| **minimal**  | You want an empty theme and your own design.                  | A bare theme set up with UnoCSS, Tailwind or plain CSS. It does not include StrataWP core, so it has no dev-server link, PHP components, review or test scripts, and `stratawp bundle` does not work with it. WordPress loads the built files: run `pnpm build --watch` while you work. |

## 3. Link the theme to WordPress

If the installer linked the theme, skip this step.

The installer finds sites made with Local and MAMP. For any other setup, make the link yourself. Replace the second path with your site's themes folder:

```bash
ln -s "$(pwd)/my-theme" /path/to/wordpress/wp-content/themes/my-theme
```

You should now see `my-theme` inside `wp-content/themes`.

## 4. Tell WordPress it is a local site

StrataWP only loads files from the dev server when WordPress runs in a **local environment**. Local and wp-env set this for you.

For other setups, open `wp-config.php` and add this line above `/* That's all, stop editing! */`:

```php
define( 'WP_ENVIRONMENT_TYPE', 'local' );
```

Without it, the theme still works, but it uses the last production build instead of the dev server.

## 5. Start the dev server

```bash
cd my-theme
pnpm dev
```

You should see:

```text
  VITE v7.3.8  ready in 466 ms

  ➜  Local:   http://localhost:3000/

  ⚡ StrataWP Dev Server Ready!

  WordPress integration active
  Block auto-discovery enabled
  PHP HMR watching for changes
```

Leave this terminal open. Open a second terminal for other commands.

While it runs, the dev server writes its address to `dist/hot`. WordPress reads that file and loads your scripts and styles from `http://localhost:3000`. When you stop the server (Ctrl+C), the file is removed and WordPress goes back to the built files in `dist/`.

## 6. Activate the theme

1. Open your site's admin, for example `http://my-site.local/wp-admin`.
2. Go to **Appearance → Themes**.
3. Find **My Theme** and click **Activate**.
4. Visit the site.

You should see the theme's front page.

## 7. Make a change

1. Open `src/scss/_base.scss`.
2. Change a value, such as a line height, and save.

The browser updates by itself. Edits to PHP files, templates, parts and `theme.json` reload the page too.

## 8. Build for production

```bash
pnpm build
```

You should see `✓ built in …` and `✓ Compiled 2 block(s) into dist/blocks`. The built files go to `dist/`. See [Building and Deploying](./building-and-deploying.md) for what to do with them.

## A tour of the theme folder

This is the basic template. Advanced and store have the same shape without `tokens/` and `__tests__/`. Minimal is much smaller.

```text
my-theme/
├── functions.php        Theme entry point: loads StrataWP core and lists the theme's components
├── style.css            Theme name, version and requirements (WordPress reads this)
├── theme.json           Colours, fonts, spacing and editor settings
├── tokens/              Design tokens: the source of theme.json's colours, fonts and spacing
├── templates/           Page layouts (front-page.html, single.html, index.html ...)
├── parts/               Template parts (header.html, footer.html)
├── patterns/            Block patterns (*.php)
├── styles/              Style variations
├── src/
│   ├── blocks/          Your custom blocks, one folder each
│   ├── images/          Images the build converts to AVIF and WebP
│   ├── js/main.ts       Front-end script
│   ├── js/editor.ts     Block editor script
│   └── scss/            Styles
├── assets/              Fonts and per-block CSS for core blocks
├── inc/                 Your PHP classes (namespace from the slug: my-theme becomes MyTheme\)
├── vendor/stratawp/core StrataWP's PHP core, shipped inside the theme
├── __tests__/           Unit tests (pnpm test)
├── e2e/                 Browser tests: smoke, accessibility and visual
├── vite.config.ts       Build settings
├── composer.json        Requires stratawp/core from Packagist
├── composer.lock        Written by composer install. Commit it.
├── pnpm-workspace.yaml  pnpm settings (which packages may run install scripts)
├── AGENTS.md and .ai/   Instructions for AI coding agents
└── dist/                Build output. Do not edit; it is rebuilt every time.
```

Files you edit most: `src/`, `templates/`, `parts/`, `patterns/`, `tokens/` and `theme.json`.

## The `stratawp` command

Every theme has the StrataWP CLI as a dev dependency. Basic, advanced and store themes pin it to the version that created the theme. Run it through pnpm from the theme folder:

```bash
pnpm stratawp --help
```

You should see the list of commands, starting with `dev`, `build` and `bundle`. Commands marked `[beta]` are new and may change. You do not need to install anything globally. [CLI Reference](./cli-reference.md) lists every command.

## Next steps

- [Developing](./developing.md): build your first block, pattern and template.
- [Testing and Quality](./testing-and-quality.md): run `pnpm test` and `pnpm review`.
- [Building and Deploying](./building-and-deploying.md): get the theme onto a live site.

## Words used in these docs

- **Block theme:** a WordPress theme built from blocks, HTML templates and `theme.json`. It works with the Site Editor. StrataWP only makes block themes.
- **Site Editor:** the WordPress screen (**Appearance → Editor**) where people edit templates, template parts and styles.
- **Template:** a whole-page layout, such as the single post page. Stored in `templates/*.html`.
- **Template part:** a reusable piece of a template, such as the header. Stored in `parts/*.html`.
- **Pattern:** a ready-made group of blocks that editors can insert. Stored in `patterns/*.php`.
- **`theme.json`:** the file that sets the theme's colours, fonts, spacing and editor options.
- **Dev server:** a local program (Vite) that rebuilds your code and reloads the browser when you save.
- **CLI:** the `stratawp` command you run in a terminal.
