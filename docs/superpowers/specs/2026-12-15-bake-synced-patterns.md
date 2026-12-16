# Bake synced patterns

Date: 2026-12-15. Issue: #183 (follow-up to #152, option 1). Builds on the clear file-hash check in #182.

## Product gate

| Field | Answer | Score |
| --- | --- | --- |
| User + evidence | Jon (dogfood). The 2026-12-13 audit found that bake leaves synced patterns in the database (#152). Jon picked "3 now, then 1" on #152 and approved this follow-up. On jonimms.com's local data, `bake:plan` lists one synced pattern as "not baked" (the plan fixture's `Sample home page copy`). | 2 |
| Metric | The number of `notBaked` entries `bake:plan` reports for a theme. | 2 |
| Baseline → target | 1 on jonimms.com local data → 0 once the pattern is baked and cleared. Other sites: unknown, so measure with `bake:plan --json`. | 2 |
| Riskiest assumption | That swapping `wp:block` refs for `wp:pattern` is acceptable. After the swap, editing the pattern in one place no longer updates every template that uses it. Jon accepted this trade-off on #152. Cheap test: the `bake.yml` e2e bakes a seeded synced pattern, clears it, and checks that the template still renders the pattern's text. | 2 |
| Hours | Build: about 8. Maintenance: about 1 a quarter, tracking WordPress changes to `wp_block` and pattern registration. | 2 |
| AI build | Not an AI feature. | n/a |

## Behaviour

**Reading.** For each published synced `wp_block` (one without `wp_pattern_sync_status` set to `unsynced`), the reader also returns:

- its `slug` (`post_name`), `content` and `modifiedGmt`;
- `usedBy`: every post that uses it through a `core/block` ref. Uses are found with `parse_blocks`, nested blocks included. Posts in the trash, auto-drafts and revisions don't count. Each use carries `id`, `type`, `slug`, and `ownTheme`, which is true only for this theme's templates and parts.

**Planning.** A synced pattern is a plan item:

- kind `pattern`, key `pattern:<slug>`, file `patterns/<slug>.php`;
- `--only patterns` selects pattern items;
- it is classified like a template. The file side is the body of the pattern file, the text after the header's closing `?>` line.

A pattern is listed in `notBaked`, with a reason, and is never planned, when any of these hold:

- the slug is not a plain slug;
- `patterns/<slug>.php` exists without a `Baked from: wp_block <id>` header for this pattern's id;
- another file in `patterns/` already registers the same pattern slug;
- the content holds `<?`, which PHP would run once the content sits in a pattern file.

**The pattern file.**

```php
<?php
/**
 * Title: <post title, or the slug>
 * Slug: <text domain>/<slug>
 * Baked from: wp_block <id>
 */
?>
<portable content>
```

- The namespace is the theme's `Text Domain` from `style.css`, or the theme slug if there is none, so theme review's THEME-007 passes.
- In the title, line breaks become spaces, and `*/` and `?>` are removed.
- The body goes through the same `makePortable` step as a template: menus inlined, own-site URLs made root-relative, everything else flagged.

**Rewriting refs.**

- In every template, part and pattern written by a bake, a `<!-- wp:block {"ref":N} /-->` becomes `<!-- wp:pattern {"slug":"<namespace>/<slug>"} /-->` when pattern N ends up in the theme. That means pattern N is baked or cleared in this run, or its file is already in step.
- A `wp:block` with any attribute besides `ref` (pattern overrides, for example) is kept and stays flagged. The swap would lose its overrides.

**Clearing.**

- A `pattern:<slug>` key is cleared by trashing its `wp_block`, after these checks:
  - the database hash check;
  - the file-hash check from #182, on the file body.
- The usage check: every use in `usedBy` must be one of this theme's templates or parts whose key is ready in the same clear. Otherwise the pattern is skipped and stays queued. The reason names the uses, because trashing the post would break them.
- The PHP clears patterns last, after the templates and parts. It looks the `wp_block` up by slug and requires exactly one published, synced match. It re-checks the modified time and the content hash, and scans for uses again, so templates trashed earlier in the same run no longer count. It refuses when the trash is turned off.

## Not in scope

- Unsynced patterns. They are ordinary inserter patterns and have no refs.
- Pattern categories. The theme does not register a site's `wp_pattern_category` terms, so baked files leave out `Categories:`.
- Rewriting uses in posts and pages. A pattern used outside the baked templates stays in the database.
