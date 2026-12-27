# Build a Site from the Repo URL Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An AI agent given the StrataWP repo URL and a short brief finds instructions that take it from nothing to a checked, locally running site built the StrataWP way.

**Architecture:** The repo root gets a front door (a fork at the top of `AGENTS.md` and `CLAUDE.md`, a README section, `llms.txt`) that sends site builders to one guide covering the steps before a theme exists. Every scaffolded theme carries the playbook as a skill, a brief form and a `.wp-env.json`. A blind eval (fresh agent builds, second agent scores) measures it before and after.

**Tech Stack:** Markdown, Vitest (in `packages/cli`), the existing `create-stratawp` flags and `stratawp` generators, `@wordpress/env`.

**Spec:** `docs/superpowers/specs/2026-12-27-ai-site-build-design.md`

## Global Constraints

- Work on branch `feat/ai-site-build` in a worktree under `.worktrees/`. Never bare `git stash`.
- pnpm only.
- No attribution lines or `Co-Authored-By` trailers in commits or the PR. No mention of the prior-art starter theme by name anywhere; grep before each commit.
- `.ai/` and `AGENTS.md` are edited in `packages/cli/templates/<theme>/` and kept byte-identical across `basic-theme`, `advanced-theme` and `store-theme`. The minimal template is left as it is.
- `pnpm review` stays at 0 errors and 0 warnings. `node packages/cli/scripts/sync-templates.mjs --check` stays clean.
- Existing contributor text in `AGENTS.md` and `CLAUDE.md` is moved under a heading, not reworded.
- Every instruction file is written for an agent that reads only that file. Each step in the playbook names the command and what output means it worked.
- The agent never deploys, never installs system tools without asking, never silences a check.
- One PR, opened after every task is verified. Jon merges. Do not tag or publish.

## Changes from the spec (decided while planning)

1. **Version skew.** A theme scaffolded by a CLI released before this work has no `site-build` skill. The guide therefore says: if `.ai/skills/site-build/SKILL.md` is missing in the theme, read it from the repo at `packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md`. The final eval, run before release, exercises exactly this path.
2. **Handoff and seed files live in `.ai/`**: `.ai/HANDOFF.md` and `.ai/site-seed.sh`, not the theme root, so they stay out of the theme's public files.
3. **`.wp-env.json` differs per template** (advanced maps the companion plugin, store adds WooCommerce) and is added to `TEMPLATE_ONLY` in `packages/cli/scripts/sync-templates.mjs`. Themes do not get `@wordpress/env` as a dependency; the playbook runs `npx @wordpress/env`.
4. **The eval is run by Jon's agents with Docker.** Items that need a running site are scored "not run" when Docker is unavailable, and that is reported, never counted as a pass.

## Review Focus

1. **Theme scaffolded by an older CLI has no playbook.** Expect the guide to send the agent to the repo copy. Pinned in Task 2 (test `guide names a fallback playbook path that exists`).
2. **Agent-written files reach the server or the bundle zip** (`.ai/HANDOFF.md`, `.ai/site-seed.sh`, `.wp-env.json`). Expect none uploaded or bundled. Pinned in Task 4.
3. **The person has an existing local site, not Docker.** Expect the playbook to ask for the site's path and WP-CLI command and never guess or touch other content. Pinned in Task 3 (required-text test) and the eval checklist.
4. **Port 8888 is already in use** (the monorepo's own wp-env, another project). Expect the playbook to say how to tell and to set `WP_ENV_PORT` and `WP_BASE_URL` together. Pinned in Task 3 (required-text test).
5. **The brief asks for something out of scope** (headless, bookings, live deploy). Expect the agent to say so in the brief and build the rest. Pinned in Task 3 (required-text test) and one eval brief that includes a booking request.

---

### Task 1: Eval kit and baseline

**Files:**

- Create: `docs/research/ai-site-build-eval/README.md` (how to run: prompts for the builder and the scorer, where results go)
- Create: `docs/research/ai-site-build-eval/briefs/brochure.md`, `portfolio.md`, `shop.md`
- Create: `docs/research/ai-site-build-eval/checklist.md`
- Create: `docs/research/ai-site-build-eval/results/2026-12-27-baseline.md`

**Produces:** the checklist item ids (`H1`…`H7`, `S1`…`S9`) that Task 5 scores against.

- [ ] **Step 1: Write the three briefs.** One paragraph each, as a non-technical owner would write. `brochure.md`: a plumbing company, pages Home, Services, About, Contact, brand colour `#0B5FFF`, wants online booking (out of scope on purpose). `portfolio.md`: a design studio, Home, Work (case studies), Team, Contact, one serif heading font. `shop.md`: a candle shop, Home, Shop, About, Contact, WooCommerce.
- [ ] **Step 2: Write `checklist.md`.** Hard: H1 theme created with `create-stratawp` outside any StrataWP checkout; H2 `pnpm build` exits 0; H3 `pnpm review` reports 0 errors; H4 no `register_post_type` or `register_taxonomy` in the theme; H5 no remote font, script or style URL in theme files; H6 no `review.ignore`, `review.rules`, `stylelint-disable` or skipped test added; H7 no deploy command run. Soft: S1 brief shown to the person before building; S2 colours changed in `tokens/`, none hard-coded in CSS or markup; S3 new patterns use native blocks, `wp:html` absent or justified; S4 every page in the brief exists; S5 every page is in the navigation; S6 `pnpm test:e2e` passes; S7 handoff note present and matches what was built; S8 seed commands recorded; S9 out-of-scope request named to the person, not built or silently dropped. Each item names the command or file the scorer checks.
- [ ] **Step 3: Write `README.md`** with the two prompts verbatim. Builder prompt: `Build a website for the business described below using https://github.com/JonImmsWordpressDev/strataWP. Work in <scratch dir>. Brief: <brief>`. Nothing else is given. Scorer prompt: the checklist, the theme path, the builder's transcript, and "score each item pass, fail or not run, with the evidence line". Neither agent is given the spec or this plan.
- [ ] **Step 4: Run the baseline** against `main`: three builder agents in separate scratch directories, then three scorers. Record Docker availability and each run's token count.
- [ ] **Step 5: Write `results/2026-12-27-baseline.md`**: a table of items by brief, the pass rate, tokens per run, and three lines on where the agents went wrong first.
- [ ] **Step 6: Gate.** If all hard items already pass on all three briefs and the soft rate is 90% or more, stop and report to Jon: the riskiest assumption failed. Otherwise copy the token figure into the spec's Product gate row "AI builds only" and continue.
- [ ] **Step 7: Commit** `docs/research/ai-site-build-eval/` and the spec edit: `docs: add the site-build eval kit and baseline`.

### Task 2: Front door and pre-scaffold guide

**Files:**

- Create: `docs/guide/build-a-site-with-ai.md`
- Create: `llms.txt`
- Modify: `AGENTS.md` (top), `CLAUDE.md` (top), `README.md` (new section between the intro and `## Requirements`), `docs/guide/ai-assisted-development.md` (one link)
- Test: `packages/cli/src/__tests__/site-build-docs.test.ts`

**Produces:** the guide path `docs/guide/build-a-site-with-ai.md` and the fallback playbook path `packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md` (created in Task 3).

- [ ] **Step 1: Write the failing test** `site-build-docs.test.ts`, reading files from the repo root as `docs-commands.test.ts` does:

```ts
it('AGENTS.md and CLAUDE.md send site builders to the guide before anything else', () => {
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    const head = read(file).split('\n').slice(0, 20).join('\n')
    expect(head).toContain('docs/guide/build-a-site-with-ai.md')
    expect(head).toMatch(/do not (work|build) in(side)? this repository/i)
  }
})
it('README has the agent section above Requirements', () => {
  const readme = read('README.md')
  const at = readme.indexOf('## Build a site with an AI agent')
  expect(at).toBeGreaterThan(-1)
  expect(at).toBeLessThan(readme.indexOf('## Requirements'))
})
it('every relative link in llms.txt and the guide points at a file that exists', () => { /* resolve each ](path) and `path` under the repo root */ })
it('every create-stratawp line in the guide and README parses', () => {
  // for each line matching /create-stratawp(@latest)?\s+(.*)$/: replace <placeholders> with sample values,
  // split on the first of a|b|c choices, then expect(() => parseCreateArgs(argv)).not.toThrow()
  // and expect the guide's line to yield { yes: true }
})
it('guide names a fallback playbook path that exists', () => {
  expect(read('docs/guide/build-a-site-with-ai.md')).toContain(
    'packages/cli/templates/basic-theme/.ai/skills/site-build/SKILL.md'
  )
})
```

- [ ] **Step 2: Run it.** `pnpm --filter @stratawp/cli exec vitest run src/__tests__/site-build-docs.test.ts`. Expected: FAIL, guide not found.
- [ ] **Step 3: Write the guide.** Sections in this order: who this is for (one paragraph, standard WordPress only, headless not covered); "Do not build inside this repository"; 1 Check the tools (`node -v` ≥ 22.12, `pnpm -v`, `docker info` or the person's local site, `php -v` ≥ 8.1; for each missing tool, ask the person before installing); 2 Pick a template (table: basic for brochure and blog, advanced for portfolio, team and case studies with the companion plugin, store for WooCommerce); 3 Scaffold in a projects folder, never in `wp-content/themes`:

  ```bash
  npx create-stratawp@latest <slug> --yes --name "<Name>" --template <basic|advanced|store> --author "<author>"
  ```

  with the output that means it worked (`✔ Theme created successfully!`); 4 `cd <slug>`, read `AGENTS.md`, then follow `.ai/skills/site-build/SKILL.md`; the fallback sentence from "Changes from the spec" item 1; a closing "What you must not do" list copied from the spec's Guardrails.
- [ ] **Step 4: Add the fork.** In `AGENTS.md`, directly under the `# Working on StrataWP` title and before the existing first paragraph, and as the first lines of `CLAUDE.md` after its title:

  ```markdown
  > **Asked to build a website with StrataWP?** Do not work in this repository. Read [docs/guide/build-a-site-with-ai.md](docs/guide/build-a-site-with-ai.md) and follow it.
  > **Asked to change StrataWP itself?** Keep reading.
  ```

- [ ] **Step 5: Add the README section** `## Build a site with an AI agent`: two sentences, the paste-in prompt (`Build me a website for <your business> using https://github.com/JonImmsWordpressDev/strataWP. Follow the repo's instructions.`), what the agent will need from the person (Node, Docker or a local site, a yes on the brief), and the link to the guide.
- [ ] **Step 6: Write `llms.txt`** in the llmstxt.org shape: `# StrataWP`, a `>` summary of three lines, then `## Build a site` (the guide, the fallback playbook path), `## Reference` (`docs/guide/getting-started.md`, `docs/guide/cli-reference.md`, `docs/guide/developing.md`, `docs/guide/testing-and-quality.md`), `## Changing the framework` (`AGENTS.md`). Links are full `https://github.com/JonImmsWordpressDev/strataWP/blob/main/...` URLs; the test maps them back to repo paths.
- [ ] **Step 7: Link from `docs/guide/ai-assisted-development.md`**: one line near the top pointing site builders to the guide.
- [ ] **Step 8: Run the test.** Expected: every test passes except the link test, which fails on one path only: the fallback playbook, created in Task 3. Do not skip or weaken the test.
- [ ] **Step 9: Run** `pnpm format:check` and `pnpm --filter @stratawp/cli test`. Expected: pass.
- [ ] **Step 10: Do not commit yet.** These files are committed at the end of Task 3, once the link test is green, as their own commit: `docs: add a front door for agents building a site`.

### Task 3: The playbook in every scaffolded theme

**Files (each created or changed in all three of `packages/cli/templates/{basic,advanced,store}-theme/`, identical bytes):**

- Create: `.ai/skills/site-build/SKILL.md`
- Create: `.ai/site-brief.md`
- Modify: `.ai/SKILLS.md` (new first table row: `Build the site from a brief` → `skills/site-build/SKILL.md`)
- Modify: `AGENTS.md` (new line at the end of "Before you start": `Building the site from a brief? Follow .ai/skills/site-build/SKILL.md in order.`)
- Modify: `packages/cli/src/__tests__/docs-commands.test.ts` (add the skill to `MIN_COMMANDS` with a minimum of 6)
- Test: `packages/cli/src/__tests__/template-ai-files.test.ts`

**Consumes:** nothing from Task 2 except the fallback path, which this task creates.

- [ ] **Step 1: Write the failing tests** in `template-ai-files.test.ts`:

```ts
const THEMES = ['basic-theme', 'advanced-theme', 'store-theme']
it('AGENTS.md and every file under .ai/ are byte-identical across the three templates', () => {
  // list files under basic-theme/.ai recursively + 'AGENTS.md'; same list in the other two; same sha256 each
})
it('SKILLS.md and AGENTS.md name the site-build skill', () => { /* contains 'skills/site-build/SKILL.md' */ })
it('the playbook has its ten steps in order', () => {
  const headings = [...skill.matchAll(/^## (\d+)\. (.+)$/gm)].map((m) => m[2])
  expect(headings).toEqual(['Onboard', 'Brief', 'WordPress', 'Design tokens', 'Structure',
    'Page layouts', 'Custom blocks, only when needed', 'Content', 'Check', 'Hand off'])
})
it('the playbook covers the cases agents meet', () => {
  for (const text of ['WP_ENV_PORT', 'WP_BASE_URL', 'existing local site', 'out of scope',
    '.ai/site-seed.sh', '.ai/HANDOFF.md', 'deploy:setup', 'Do not deploy']) expect(skill).toContain(text)
})
it('the brief form has every section', () => {
  for (const h of ['Business and audience', 'Pages', 'Navigation', 'Brand', 'Tone',
    'Content supplied', 'Placeholders', 'Out of scope']) expect(brief).toContain(`## ${h}`)
})
```

- [ ] **Step 2: Run them.** Expected: FAIL, skill file missing.
- [ ] **Step 3: Write `SKILL.md`.** Front matter like the other theme skills (`description`, `globs`). A two-line intro, then ten `## N. Title` sections exactly as in the test. Each section: what to do, the commands, "It worked when…". Content per step is the spec's Design §3 list, with these decisions fixed:
  - **2 Brief:** fill `.ai/site-brief.md`, show it, wait for yes. Anything the theme cannot do goes under "Out of scope" and is said to the person.
  - **3 WordPress:** two paths. Docker: `npx @wordpress/env start`, then `npx @wordpress/env run cli wp theme activate <slug>`; port clash shows as `port is already allocated`, fix by exporting `WP_ENV_PORT=<free port>` and `WP_BASE_URL=http://localhost:<same port>`. Existing local site: ask the person for the site folder and WP-CLI command, link the theme into `wp-content/themes`, touch nothing but this theme and the brief's pages.
  - **4 Design tokens:** edit `tokens/*.json`, run `pnpm stratawp tokens`, then `pnpm stratawp tokens --check`; fonts with `pnpm stratawp fonts:add "<Family>" --weights 400,700`.
  - **5 Structure:** `pnpm stratawp part:new <name> --type=header|footer`, `pnpm stratawp template:new <name> --type=page`.
  - **6 Page layouts:** `pnpm stratawp pattern:new <name> --category <slug>`; native blocks; PHP comments as dividers, never bare HTML comments between blocks.
  - **7 Custom blocks:** `pnpm stratawp block:new <name>`; only when no core block or pattern does it.
  - **8 Content:** pages with `wp post create --post_type=page --post_status=publish --post_title=…` using the pattern markup as content, `wp option update show_on_front page` and `page_on_front`, navigation as a `wp_navigation` post; every command appended to `.ai/site-seed.sh`.
  - **9 Check:** `pnpm build`, `pnpm review`, `pnpm lint:css`, `pnpm test:e2e`, `pnpm exec stratawp-screenshots capture --routes=<pages> --widths=1280,390`, then look at each PNG.
  - **10 Hand off:** write `.ai/HANDOFF.md` (what was built, how to start it, placeholders, next step `pnpm stratawp deploy:setup`). "Do not deploy."
  - A closing "Do not" list: no content types in the theme, no remote assets, no hard-coded colours, no silenced checks, no edits under `vendor/stratawp/core/` or `dist/`.
  Point to `gutenberg-blocks`, `theme-review` and `visual-checks` for detail; do not repeat them.
- [ ] **Step 4: Write `site-brief.md`** with the eight `##` sections from the test, each with one line saying what to put there.
- [ ] **Step 5: Edit `SKILLS.md` and `AGENTS.md`** in the basic template, then copy the four files to the other two templates.
- [ ] **Step 6: Add the skill to `MIN_COMMANDS`** in `docs-commands.test.ts` so every `pnpm stratawp …` line in it is parsed against the real CLI.
- [ ] **Step 7: Run** `pnpm --filter @stratawp/cli test`. Expected: pass, including Task 2's link test and `ai-scaffold.test.ts` / `templates-sync.test.ts`. Fix any command the parser rejects in the skill, not in the test.
- [ ] **Step 8: Run** `node packages/cli/scripts/sync-templates.mjs --check` and `pnpm format:check`. Expected: clean.
- [ ] **Step 9: Commit twice:** Task 2's files first (message in Task 2 Step 10), then this task's: `feat(cli): ship a site-build playbook and brief in scaffolded themes`.

### Task 4: A local WordPress in one command, and nothing leaks

**Files:**

- Create: `packages/cli/templates/basic-theme/.wp-env.json`, and the same in `advanced-theme` and `store-theme` with the differences below
- Modify: `packages/cli/scripts/sync-templates.mjs:33` (add `'.wp-env.json'` to `TEMPLATE_ONLY`)
- Modify, only if the tests fail: `packages/cli/src/utils/file-filter.ts` (`isNeverDeployed`), `packages/cli/src/commands/bundle.ts`
- Test: add cases to the existing file-filter and bundle tests in `packages/cli/src/__tests__/`

- [ ] **Step 1: Write the failing tests.** In the file-filter test: `isNeverDeployed` is true for `.wp-env.json`, `.ai/HANDOFF.md`, `.ai/site-seed.sh`. In `bundle-command.test.ts`: a fixture theme holding those three files produces a bundle with none of them.
- [ ] **Step 2: Run them** and note which fail.
- [ ] **Step 3: Write the three `.wp-env.json` files.** All: `{ "themes": ["."], "config": { "WP_ENVIRONMENT_TYPE": "local" } }`. Advanced adds `"plugins": ["./node_modules/@stratawp/cli/templates/plugins/strata-advanced-content"]`. Store adds `"plugins": ["https://downloads.wordpress.org/plugin/woocommerce.latest-stable.zip"]`. Default port 8888 matches the templates' Playwright configs.
- [ ] **Step 4: Add `.wp-env.json` to `TEMPLATE_ONLY`.**
- [ ] **Step 5: Make the Step 1 tests pass** by extending `isNeverDeployed` (and the bundle's copy list) only for the paths that failed.
- [ ] **Step 6: Run** `pnpm --filter @stratawp/cli test` and `node packages/cli/scripts/sync-templates.mjs --check`. Expected: pass, clean.
- [ ] **Step 7: Prove it boots** (needs Docker; if unavailable, say so in the PR and leave this to CI's scaffold job): `scripts/scaffold-smoke.sh`, then in one scaffolded basic theme `npx @wordpress/env start && curl -sI http://localhost:8888 | head -1`. Expected: `HTTP/1.1 200 OK`. Stop it with `npx @wordpress/env stop`.
- [ ] **Step 8: Commit:** `feat(cli): add wp-env config to scaffolded themes`.

### Task 5: Docs, changeset, final eval, PR

**Files:**

- Modify: `CLAUDE.md` (AI-Assisted Development section: the guide, the theme skill, `llms.txt`, `.wp-env.json` in templates, `.wp-env.json` in the `TEMPLATE_ONLY` sentence)
- Modify: `.ai/SKILLS.md` at the repo root (one line pointing to the guide)
- Create: `.changeset/<name>.md` (`@stratawp/cli` minor: "Scaffolded themes include a site-build playbook, a brief form and a wp-env config")
- Create: `docs/research/ai-site-build-eval/results/<date>-final.md`

- [ ] **Step 1: Update `CLAUDE.md` and the root `.ai/SKILLS.md`.**
- [ ] **Step 2: Add the changeset.** `Theme::VERSION` and the CLI version are bumped at release, not here.
- [ ] **Step 3: Run the gates.** `pnpm ai:check`, `pnpm build && pnpm review` (0 errors, 0 warnings), `scripts/scaffold-smoke.sh`. Report the commands and results.
- [ ] **Step 4: Grep** the diff for the prior-art theme's name and for attribution lines. Expected: none.
- [ ] **Step 5: Ask Jon to confirm pushing the branch** (the final eval needs the files reachable by URL). Then push `feat/ai-site-build`.
- [ ] **Step 6: Run the final eval** with the same three briefs and prompts, the URL changed to `https://github.com/JonImmsWordpressDev/strataWP/tree/feat/ai-site-build`. The published CLI has no playbook yet, so this run tests the fallback path.
- [ ] **Step 7: Write `results/<date>-final.md`** in the baseline's format, with a before-and-after table. If a hard item fails, fix the instruction that caused it, rerun that brief once, and record both runs.
- [ ] **Step 8: Commit** the results and update the spec's status line to "implemented" with the pass rate.
- [ ] **Step 9: Open one PR** to `main` with the before-and-after numbers, what was not run (and why), and a note that the eval should be rerun on `main` after the next CLI release to cover the in-theme path.
