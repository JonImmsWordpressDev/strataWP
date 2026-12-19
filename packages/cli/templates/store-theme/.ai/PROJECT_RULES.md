# Project rules

What this theme has already decided, so no one decides it twice. Read it before a change; add to it when your change settles something a later agent would otherwise have to rediscover.

## Theme facts

- Block theme (FSE) on the StrataWP framework. Core is in `vendor/stratawp/core/`, replaced on framework updates.
- Components: _(list the ones in `functions.php`)_
- Blocks: _(list `src/blocks/*`)_
- Palette, type and spacing: _(summarize the `theme.json` presets)_

## Conventions

- Components implement `ComponentInterface` and are added in `functions.php` or through the `stratawp_theme_components` filter.
- Blocks live in `src/blocks/<name>/` with a `block.json`; the build registers them.
- Patterns use native blocks, with no bare HTML comments between blocks.

## Decision log

Newest at the bottom. One entry per settled decision:

```md
### YYYY-MM-DD - Title

- **Context:** why it came up.
- **Decision:** what was chosen, and where it lives.
- **Key Learning:** what a later change must keep in mind.
```
