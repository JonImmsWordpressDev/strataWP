/**
 * Lighthouse CI budget for StrataWP.
 *
 * Target: 100 in all four categories, on mobile and desktop, for every
 * example theme right after `wp theme activate` (default content, logged out).
 * LCP/CLS/TBT budgets stay on top of the category scores.
 *
 * The CI workflow (.github/workflows/perf.yml) boots wp-env, activates one
 * theme per matrix job (the three examples, plus a theme scaffolded from the
 * packed CLI) and runs this config once per preset:
 *
 *   STRATAWP_LH_PRESET=mobile  pnpm test:perf
 *   STRATAWP_LH_PRESET=desktop pnpm test:perf
 *
 * Reports land in lighthouse-reports/<preset>/ and
 * scripts/lighthouse-report.mjs turns them into the gap report.
 *
 * The job is a merge gate: each URL is measured 3 times and every assertion
 * checks the median of those runs, so one noisy run neither fails nor passes
 * the build on its own.
 */

const PRESETS = ['mobile', 'desktop']
const preset = PRESETS.includes(process.env.STRATAWP_LH_PRESET)
  ? process.env.STRATAWP_LH_PRESET
  : 'desktop'

/**
 * Audits that cannot reach a passing score for a reason outside our control.
 * Keep this short and give every entry a reason a reviewer can check.
 *
 * Each entry turns that audit's own assertion off and lowers its category's
 * floor to `minScore` (the category stays at 1 when it has no entry).
 * `presets` limits the entry to some presets; it applies to all when omitted.
 *
 * Example:
 *   {
 *     audit: 'meta-description',
 *     category: 'seo',
 *     minScore: 0.92,
 *     presets: ['mobile', 'desktop'],
 *     reason: 'Meta descriptions come from an SEO plugin, which a fresh theme does not ship.',
 *   },
 */
const ALLOWLIST = [
  {
    audit: 'meta-description',
    category: 'seo',
    // The only failing SEO audit, which scores the category at 0.91.
    minScore: 0.9,
    reason:
      'Meta descriptions are SEO plugin territory under the WordPress.org theme guidelines; a theme-printed one would duplicate the tag SEO plugins already write.',
  },
]

const activeAllowlist = ALLOWLIST.filter(
  (entry) => !entry.presets || entry.presets.includes(preset)
)

function categoryFloor(category) {
  return activeAllowlist
    .filter((entry) => entry.category === category)
    .reduce((floor, entry) => Math.min(floor, entry.minScore), 1)
}

/**
 * Transferred bytes per resource type on every measured page, for every theme
 * and preset (the largest page sets the budget, plus a small margin). The gap
 * report prints the measured sizes next to these budgets.
 */
const BYTE_BUDGETS = {
  // Measured 2026-12-15: 34279 B on the front page of all three themes, mobile
  // and desktop. 2026-12-16: 38392 B on the single post of all three themes,
  // which also loads core's comment-reply script.
  script: 42000,
  // Measured 2026-12-15: 8884 B (basic), 9251 B (advanced), 9687 B (store).
  stylesheet: 11000,
}

const assertions = {
  'categories:performance': ['error', { minScore: categoryFloor('performance') }],
  'categories:accessibility': ['error', { minScore: categoryFloor('accessibility') }],
  'categories:best-practices': ['error', { minScore: categoryFloor('best-practices') }],
  'categories:seo': ['error', { minScore: categoryFloor('seo') }],
  'largest-contentful-paint': ['error', { maxNumericValue: 2000 }],
  'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
  'total-blocking-time': ['error', { maxNumericValue: 200 }],
  // Not part of a category score: warn now, ratchet to error later.
  // Lighthouse 13 folded modern-image-formats and uses-responsive-images
  // into this insight.
  'image-delivery-insight': ['warn', { maxLength: 0 }],
  'unused-css-rules': ['warn', { maxLength: 0 }],
}
for (const [type, bytes] of Object.entries(BYTE_BUDGETS)) {
  assertions[`resource-summary:${type}:size`] = ['error', { maxNumericValue: bytes }]
}
for (const entry of activeAllowlist) assertions[entry.audit] = 'off'

module.exports = {
  ci: {
    collect: {
      // The front page, and a single post: basic-theme's critical CSS is
      // generated from the front page only, so the post shows what it costs
      // on a page it was not generated from.
      url: ['http://localhost:8888/', 'http://localhost:8888/hello-world/'],
      numberOfRuns: 3,
      // Lighthouse defaults to mobile emulation and throttling.
      settings: preset === 'desktop' ? { preset: 'desktop' } : {},
    },
    // lhci's default ('optimistic') checks the best of the 3 runs.
    assert: { aggregationMethod: 'median', assertions },
    upload: { target: 'filesystem', outputDir: `./lighthouse-reports/${preset}` },
  },
  PRESETS,
  ALLOWLIST,
  BYTE_BUDGETS,
}
