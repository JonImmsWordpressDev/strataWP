# Developer directions

Your standing rules for every AI agent on this theme. Agents read this before each task and follow it over any other file in `.ai/`. Replace the placeholders; delete what you do not need.

## Rules that ship with the theme

- Finish with `pnpm ai:check` and `pnpm review` (0 errors).
- The text domain is the theme slug, in `style.css`, every gettext call and every pattern slug.
- No remote scripts, styles or fonts; bundle them.
- Check the **Theme type** in `.ai/agent-state.md` before touching templates: block themes use `templates/*.html`, classic themes PHP templates, hybrid themes both.

## Design

- Colors: _(name the `theme.json` palette slugs agents should use)_
- Type: _(families and the font size scale)_
- Spacing: _(the spacing presets and layout widths)_

## Code

- PHP: _(namespace, where helpers live)_
- CSS: _(naming, utilities, what to avoid)_
- TypeScript: _(libraries to use or avoid)_

## Off limits

- _(for example: "Ask before changing the checkout templates")_
