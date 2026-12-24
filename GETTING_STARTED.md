# Getting Started with StrataWP

The getting-started guide now lives in `docs/guide`, so there is one copy to keep current:

**[Getting started with StrataWP](docs/guide/getting-started.md)**

It covers the requirements, creating a theme, linking it to WordPress, the dev server and a tour of the theme folder. The [README](./README.md) has the short version and a worked "make your first block" example.

## The short version

Run this in a projects folder, not inside `wp-content/themes`:

```bash
npx create-stratawp@latest my-theme
cd my-theme
pnpm dev
```

Then activate the theme under **Appearance → Themes** in your local WordPress site.

## Where to go next

| You want to                                 | Page                                                           |
| ------------------------------------------- | -------------------------------------------------------------- |
| Build blocks, patterns, parts and templates | [Developing](docs/guide/developing.md)                         |
| Test and review a theme                     | [Testing and Quality](docs/guide/testing-and-quality.md)       |
| Bring Site Editor changes into your files   | [Site Editor and Bake](docs/guide/site-editor-and-bake.md)     |
| Build a zip or deploy to a server           | [Building and Deploying](docs/guide/building-and-deploying.md) |
| Move a 2.x theme to 3.0                     | [Upgrading from 2.x](docs/guide/upgrading-from-2x.md)          |
| Look up a command                           | [CLI Reference](docs/guide/cli-reference.md)                   |
| Fix a problem                               | [Troubleshooting](docs/guide/troubleshooting.md)               |
