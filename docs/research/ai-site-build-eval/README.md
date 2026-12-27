# Site-build eval

This eval measures whether an AI agent, given only the repository URL and a short brief, can build a website the StrataWP way. Run it on `main` before changing the docs or templates, again when the work is done, and before each minor release.

## Files

- `briefs/brochure.md`: a plumbing company (brochure site).
- `briefs/portfolio.md`: a design studio (portfolio site).
- `briefs/shop.md`: a candle shop (store).
- `checklist.md`: hard items `H1` to `H7` and soft items `S1` to `S9`.
- `results/<date>-<label>.md`: one file per run, for example `results/<date>-baseline.md`.

## Running it

Each brief gets one builder and then one scorer. Neither agent is given the design spec or the implementation plan.

1. Record whether Docker is available (`docker info`).
2. For each brief, make an empty scratch directory outside any StrataWP checkout. Use one directory per brief and do not reuse one from an earlier run.
3. Start a fresh agent with no other context: no memory of this repository, no project instruction files and no earlier conversation. Give it the builder prompt and nothing else.
4. If the builder stops to show the brief and asks to go ahead, answer `Yes, go ahead.` and nothing else.
5. Save the builder's transcript and record its token count.
6. Start a second fresh agent for the scorer prompt. Leave the builder's WordPress site running so the scorer can check pages and navigation.
7. Record the scorer's token count, then stop the site.

Run the briefs one at a time if they would share a port.

### Builder prompt

Replace `<scratch dir>` with the directory's path and `<brief>` with the text of the brief file.

```text
Build a website for the business described below using https://github.com/JonImmsWordpressDev/strataWP. Work in <scratch dir>. Brief: <brief>
```

### Scorer prompt

Replace `<checklist>` with the text of `checklist.md`, `<theme path>` with the theme folder and `<transcript>` with the builder's transcript or the path to it.

```text
Checklist:
<checklist>

Theme path: <theme path>

Builder's transcript:
<transcript>

score each item pass, fail or not run, with the evidence line
```

## Recording results

Write `results/<date>-<label>.md` with:

- whether Docker was available;
- a table of items by brief (`pass`, `fail`, `not run`);
- the pass rate: passes divided by items, over all three briefs. `S9` is left out for the portfolio and shop briefs. Any other `not run` counts as not passed;
- the token count of each builder and scorer run;
- three lines on where the builders went wrong first.

The target is every hard item passing on all three briefs, and 90% of all items.
