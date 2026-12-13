# @stratawp/theme-review

## 0.2.0

### Minor Changes

- 4dd58cf: The parity check now compares at a wider 1920px viewport, measures the header and footer groups, and reports blocks the editor marks invalid. Theme review adds THEME-014, which warns when block markup references a preset slug that theme.json does not define.

  The CLI theme templates gain styling parity between the editor and the front end: a shared base stylesheet, header and footer built from blocks, block CSS, a Dark section style, and fixes to the query and other patterns.

  The minimal template gets theme.json v3 typography and editor styles.

  The default deploy config now includes `styles/**`, so Dark section style files ship with a deploy.

  The vendored core in the templates adds the BlockStyles component and delivers the chosen font pairing through theme.json.

## 0.1.0

### Minor Changes

- bf392c0: Add `@stratawp/theme-review`, a theme checker that approximates the WordPress.org theme guidelines and detects whether a theme is block, classic, or hybrid. The CLI gains `stratawp theme:review`, and generated themes ship the checker with a `review` script. `pnpm ai:setup` records the detected theme type for agents.
