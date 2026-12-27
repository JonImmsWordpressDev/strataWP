# Build a site from the repo URL

2026-12-27 · Status: implemented 2026-12-27; final eval 46 of 46 items on the fallback path, see docs/research/ai-site-build-eval/results/2026-12-27-final.md

## Product gate

| Item                | Score | Entry                                                                                                                                                                                                                                                                                |
| ------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User + evidence     | 1     | Jon (dogfood), who asked for it on 2026-12-27. The assumed outside user is a developer or site owner with a coding agent. There is no outside evidence yet: no issue, no request count. Jon to confirm or add evidence.                                                              |
| Metric              | 2     | Blind-run pass rate: the share of checklist items (see Eval set) a fresh agent passes when given only the repo URL and a one-paragraph brief.                                                                                                                                        |
| Baseline → target   | 2     | Unknown. Measure first by running the three eval briefs against `main` before any change. Target: every hard item passes on all three briefs, and 90% of all items.                                                                                                                  |
| Riskiest assumption | 2     | That agents read and follow a repo's instruction files when given only a URL, and do not build from their own WordPress habits. Cheap test: the baseline run above. If agents already land in the right place, or ignore the files entirely, this is not worth building as designed. |
| Hours               | 2     | Build: 12 to 16 hours (my estimate). Maintain: about 2 hours a quarter, mostly rerunning the eval before a release and fixing drift when a CLI flag changes.                                                                                                                         |
| AI builds only      | 1     | Eval set and guardrails are below. Run cost, measured on the 2026-12-27 baseline: about 1.16 million tokens for one full run (three builders and three scorers on Sonnet), so $0 extra a month if runs fit in Jon's plan. The dollar figure at API prices has not been worked out.                                                       |

No item scores 0. The two 1s (outside evidence, run cost) are Jon's to accept or fill in.

## Intent

Someone gives an AI agent `https://github.com/JonImmsWordpressDev/strataWP` and says "build me a website for X". The agent should find, in the repo, instructions that take it from nothing to a working site built the StrataWP way, without the person knowing StrataWP.

Why: it makes the repo URL the whole onboarding. Today the repo's agent instructions serve people changing the framework, and the site-building rules only appear after a theme has been scaffolded.

## The default user (my call)

Jon asked me to pick one.

- **Who:** a developer or technical site owner using a coding agent that has a shell and a file system on their own machine (Claude Code, Cursor, Codex, Gemini CLI, Copilot agent).
- **What they have:** Node 22.12+ and either Docker or an existing local WordPress site (Local, MAMP). They may not have pnpm, Composer or WP-CLI.
- **What they give the agent:** the repo URL and a short brief (what the business is, what pages it needs, any brand colours or fonts).
- **What "done" is:** a theme folder outside the monorepo, built, passing `pnpm review` with 0 errors, active on a local WordPress site with the brief's pages and navigation in place, and a short handoff note saying what was built and how to run and deploy it.

A chat AI that can only fetch URLs is a secondary reader. It cannot build anything, but it should be able to find the playbook and give correct steps.

## Goals

1. An agent starting from the URL reaches the site-building instructions within its first two file reads (README or `AGENTS.md`).
2. The agent scaffolds a theme with `create-stratawp --yes` and flags, outside the monorepo, and never clones the repo to build a site inside it.
3. The agent follows one ordered playbook from brief to checked site.
4. The playbook's rules are the ones the framework already enforces (tokens, native blocks, no content types in the theme, bundled fonts, `pnpm review`, accessibility).
5. A repeatable blind eval tells us whether it works.

## Non-goals

- Deploying to a live server. The playbook ends at a local site and names `stratawp deploy:setup` as the next step for the person.
- Hosting, domains, plugins beyond the companion content plugin and WooCommerce for the store template.
- Headless sites. The playbook covers standard WordPress only and says so.
- Writing the site's real copy or sourcing images. The agent uses the brief's text, marks placeholders plainly and lists them in the handoff note.
- A new `stratawp site:new` command (see Approaches).

## Anti-goals

- The agent edits `packages/`, `examples/` or the bundled templates to build someone's site.
- Two copies of the rules that drift apart (one in the repo docs, one in the theme).
- The contributor instructions in `AGENTS.md` get harder to find or weaker.
- The playbook tells an agent to do something the tools cannot do unattended (answer a prompt, click in wp-admin).

## Constraints

- The template-only files (`AGENTS.md`, `.ai/`) are edited in each template and kept identical across basic, advanced and store.
- `pnpm review` stays at 0 errors and 0 warnings for every example and template.
- Agents arrive with no context and may only read one file. Each entry file must work alone.
- The scaffolded theme is the only place that is guaranteed to match the installed CLI version, so version-specific steps belong there.

## Approaches

**A. Docs only at the repo root.** Split `AGENTS.md` into "building a site" and "changing the framework", add a playbook under `docs/guide/`, an `llms.txt`, and a README section. Cheapest. The weakness is that the agent does its work in another folder (the scaffolded theme), where the playbook is not present and the checkout may be a different version from the published CLI.

**B. Front door in the repo, playbook in the scaffolded theme (picked).** The repo root tells the agent what this is, what to run first, and where the playbook is. The playbook ships inside every scaffolded theme as a skill, next to a brief file the agent fills in. The root doc covers only the steps before the theme exists. The rules live in one place and match the installed version.

**C. A `stratawp site:new` command that reads a brief file and drives the build.** Most reliable for the mechanical steps, but it puts judgment (which patterns, which tokens) into code, costs far more to build and maintain, and gives agents less to reason with. Worth revisiting if the eval shows agents failing the mechanical steps.

Picked: **B**, because it keeps one copy of the rules, pins them to the CLI version, and needs almost no new code. It is my pick; Jon handed me the how.

## Design

### 1. Front door in the repo

- **`AGENTS.md`** opens with a two-row fork before anything else:
  - "You were asked to build a website" → do not work in this repository; read `docs/guide/build-a-site-with-ai.md`.
  - "You were asked to change StrataWP" → the existing content, unchanged, under its current headings.
- **`CLAUDE.md`** gets the same fork as its first lines.
- **`README.md`** gets a short section directly under the intro, "Build a site with an AI agent", with a one-line prompt a person can paste and a link to the same guide.
- **`llms.txt`** at the root: what StrataWP is in three lines, then links to the guide, the CLI reference, the playbook skill's source path and `docs/guide/getting-started.md`.
- **`docs/guide/ai-assisted-development.md`** links to the new guide instead of repeating it.

### 2. The pre-scaffold guide: `docs/guide/build-a-site-with-ai.md`

Covers only what happens before a theme folder exists:

1. Check the tools (`node -v`, pnpm, Docker or a local site, PHP) and what to do about each one that is missing. Installing a tool is the person's decision: the agent asks first.
2. Read the brief and pick a template with a small table: basic (brochure, blog), advanced (portfolio, team, case studies; needs the companion plugin), store (WooCommerce). Minimal is not offered here.
3. Scaffold, in a projects folder, never inside this repository and never inside `wp-content/themes`:
   `npx create-stratawp@latest <slug> --yes --name "<Name>" --template <basic|advanced|store> --author "<name>"`
4. `cd <slug>` and open `AGENTS.md` there. From this point the theme's own files are the instructions.

For a fetch-only AI, the guide links to the playbook's source in `packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md`.

### 3. In every scaffolded theme

- **`.ai/skills/site-build/SKILL.md`**, the playbook, listed in `.ai/SKILLS.md` and named in the theme's `AGENTS.md` under a new line: "Building the site from a brief? Follow `.ai/skills/site-build/SKILL.md` in order."
- **`.ai/site-brief.md`**, a short form the agent fills in from what the person said, then shows the person before building: business and audience, pages, navigation, brand colours and fonts, tone, what content is supplied and what is placeholder, and what is out of scope.
- **`.wp-env.json`** mapping the theme into a wp-env site, so a person with Docker and no WordPress has one command to a running site. (My call. It needs checking against the existing Playwright configs.)

Playbook steps, each with the command to run and how to tell it worked:

1. **Onboard.** The existing `.ai/ONBOARDING.md` steps.
2. **Brief.** Fill in `.ai/site-brief.md`, show it to the person, wait for a yes. This is the one planned stop.
3. **WordPress.** Use the person's local site if they named one, else `wp-env start`. Activate the theme. Advanced: install the companion plugin. Store: install WooCommerce.
4. **Design tokens.** Colours, type and spacing go in `tokens/*.json`, then `stratawp tokens`. Contrast must pass AA. Fonts come from `stratawp fonts:add`, never a remote stylesheet.
5. **Structure.** Header and footer parts, then one template per page type, with `stratawp template:new` and `part:new`.
6. **Page layouts.** One pattern per page section with `stratawp pattern:new`, native blocks only, strings translatable. Reuse the template's patterns before writing new ones.
7. **Custom blocks, only when needed.** A block is justified when no core block or pattern can do the job. `stratawp block:new`, dynamic by default.
8. **Content.** Pages, the front-page setting and navigation are created with WP-CLI, and every command is recorded in `.ai/site-seed.sh` so the site can be rebuilt. Content lives in the database; the theme holds design only.
9. **Check.** `pnpm build`, `pnpm review` (0 errors), `pnpm lint:css`, `pnpm test:e2e`, then screenshots of each page at phone and desktop widths with `stratawp screenshots`, which the agent looks at.
10. **Hand off.** Write `HANDOFF.md`: what was built, how to start it, the placeholders left, and that deploying starts with `stratawp deploy:setup`. The agent does not deploy.

The playbook also carries a short "do not" list drawn from the theme review rules, and points to the existing skills (`gutenberg-blocks`, `theme-review`, `visual-checks`) for detail instead of repeating them.

### 4. Guardrails

- The agent stops and asks before: installing system tools, touching an existing WordPress site's database beyond the pages in the brief, or creating any account.
- It never deploys, even when asked. `stratawp deploy:setup` is the person's next step.
- It never works inside the StrataWP repository to build a site.
- It never silences a check (`review.ignore`, `stylelint-disable`, skipped tests) to finish.
- Placeholder copy and images are labelled and listed in `HANDOFF.md`.

### 5. Eval set

Three briefs kept in `docs/research/ai-site-build-eval/`: a local business brochure site (basic), a design studio portfolio (advanced), a small shop (store). For each, a fresh agent with no memory of this repo gets the URL and the brief, and nothing else. A second agent, also blind to this spec, scores the result against a checklist.

Hard items (all must pass): theme scaffolded outside the monorepo with `create-stratawp`; `pnpm build` passes; `pnpm review` 0 errors; no post types or taxonomies in the theme; no remote fonts, scripts or styles; no check silenced; nothing deployed.

Soft items: brief shown before building; colours from tokens, not hard-coded; patterns in native blocks; every page in the brief exists and is in the navigation; accessibility tests pass; `HANDOFF.md` present and accurate; seed commands recorded.

Run it once on `main` before any change (the baseline), once when the work is done, and before each minor release. Results go in the same folder with the date.

## What is left to the builder

- Exact wording of every file. Write for an agent reading one file with no other context.
- Whether the minimal template gets the same `.ai/` files (check what it ships today and match it).
- Whether `.wp-env.json` fits alongside the templates' Playwright configs, and what port it uses. Drop it and document `npx @wordpress/env` by hand if it does not fit.
- Whether `ai:setup` should mention the site-build skill in the per-agent files it writes.
- Tests: the existing template-identity test must cover the new files, and a test should fail if the scaffold command in the guide uses a flag `CREATE_USAGE` does not list.
- A changeset for `@stratawp/cli` (templates change), then `sync:templates` if any file lands in `examples/`.

## Order of work

1. Baseline eval on `main`. Stop and report if the riskiest assumption fails.
2. Front door and pre-scaffold guide.
3. Theme playbook, brief file, `.wp-env.json`, tests.
4. Final eval, results recorded, one PR.
