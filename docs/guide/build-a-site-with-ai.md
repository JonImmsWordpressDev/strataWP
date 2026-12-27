---
title: Build a site with an AI agent
description: Instructions for an AI agent asked to build a WordPress website with StrataWP, from checking the tools to opening the new theme.
group: Start here
order: 14
---

## Who this is for

You are an AI agent with a shell and a file system on a person's computer, and they asked you to build them a website with StrataWP. This page covers the steps before the theme exists. After that, the files inside the new theme are your instructions. It covers standard WordPress sites only. Headless sites are not covered; if the person wants one, say so before you start. If you can only read web pages and cannot run commands, give the person these steps and the [playbook](#4-open-the-theme-and-follow-its-instructions).

## Do not build inside this repository

This repository is the StrataWP framework. Do not clone it to build a website, do not edit `packages/`, `examples/` or the bundled templates to make someone's site, and do not create the site's theme inside it. The `create-stratawp` package from npm gives you a theme of your own.

## 1. Check the tools

Run these and read the output:

| Check         | Needed                                     | It worked when                                                      |
| ------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| `node -v`     | 22.12 or later                             | it prints `v22.12.0` or a higher version                            |
| `pnpm -v`     | 11 or later; 12 is best                    | it prints a version number of 11 or higher                          |
| `docker info` | Docker, unless the person has a local site | it exits without an error, which means the Docker daemon is running |
| `php -v`      | 8.1 or later                               | it prints `PHP 8.1` or a higher version                             |

You need Docker or a local WordPress site (Local, MAMP), not both. If `docker info` fails, ask the person whether they have a local site, or can start Docker if it is installed. If they have neither, ask the person how they want to continue. Do not install Docker or a local WordPress app yourself.

For any other tool that is missing or too old, tell the person what is missing and ask before you install it. Installing a tool is their decision. If you cannot continue without it, stop and tell them why.

## 2. Pick a template

Read what the person told you and match their words:

| The brief mentions                                  | Template   | Notes                                                                                              |
| --------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------- |
| Case studies, portfolio, team members, testimonials | `advanced` | Needs the companion plugin `strata-advanced-content` in the WordPress site for those content types |
| Products, cart, checkout, WooCommerce               | `store`    | Needs WooCommerce in the WordPress site                                                            |
| Anything else, such as a brochure site or a blog    | `basic`    |                                                                                                    |

If the brief matches both `advanced` and `store`, ask the person which matters more.

Tell the person which template you picked and why. If they asked for something the theme cannot do, such as online booking or member logins, name it to them now. Do not build it quietly, as a plugin or any other way.

**The person sees and approves a written brief before anything is built.** Before that yes you may only create the theme (step 3), onboard it (`pnpm install`, `pnpm ai:setup` and reading the theme) and write the brief file. Nothing is built. The brief covers: the business and its audience, the pages, the navigation, brand colors and fonts, tone, which content they supplied and which will be placeholder, and what is out of scope. The new theme's instructions tell you where to save it (`.ai/site-brief.md`).

## 3. Create the theme

Run this in a projects folder. Never run it inside this repository, and never inside `wp-content/themes`.

```bash
npx create-stratawp@latest <slug> --yes --name "<Name>" --template <basic|advanced|store> --author "<author>"
```

- `<slug>`: the folder name, in lowercase letters, numbers and hyphens.
- `<Name>`: the theme name, usually the business name.
- `<author>`: the person's name or business name.

`--yes` means the command asks nothing. It worked when the output includes:

```
✔ Theme created successfully!
```

If it fails, read the error and fix the cause. Do not create the theme files by hand.

## 4. Open the theme and follow its instructions

```bash
cd <slug>
```

Read `AGENTS.md` in that folder, then follow `.ai/skills/site-build/SKILL.md` in order.

If your theme has no `.ai/skills/site-build/SKILL.md`, the published `create-stratawp` you ran is older than the playbook. Read [the playbook in the StrataWP repository](../../packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md) and follow it inside your theme. Its path is `packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md`, and it is also at https://github.com/JonImmsWordpressDev/strataWP/blob/main/packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md.

## What you must not do

- Do not install other system tools, change an existing WordPress site's database beyond the pages in the brief, or create any account without stopping to ask the person first.
- Do not deploy. Stop at the local site; `stratawp deploy:setup` is the person's next step.
- Do not work inside the StrataWP repository to build a site.
- Do not silence a check to finish: no `review.ignore`, no `stylelint-disable`, no skipped tests.
- Do not leave placeholder copy or images unmarked. Label them and list them in `HANDOFF.md` at the theme root.
