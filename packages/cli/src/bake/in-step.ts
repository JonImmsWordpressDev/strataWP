import { normalise, sha256 } from './hash'
import type { BakeManifest } from './manifest'
import type { BakePlan, PlanItem } from './plan'
import type { SiteSnapshot } from './reader'
import { stylesDbHash, userStyles } from './styles'

/**
 * The in-step items whose database copy the site uses instead of the theme file. Nothing differs
 * today, but a later edit to the file would not show until the copy is cleared. Synced patterns
 * are left out: a `wp_block` post does not override a pattern file.
 */
export function overridingItems(plan: BakePlan): PlanItem[] {
  return plan.items.filter((i) => i.classification.status === 'in-step' && i.kind !== 'pattern')
}

/** The hash bake records for an item's database copy, or null when the site has none. */
export function itemDbHash(item: PlanItem, snapshot: SiteSnapshot): string | null {
  if (item.kind === 'styles') {
    const user = snapshot.globalStyles ? userStyles(snapshot.globalStyles.content) : null
    return user ? stylesDbHash(user) : null
  }
  const type = item.kind === 'template' ? 'wp_template' : 'wp_template_part'
  const site =
    item.kind === 'pattern'
      ? snapshot.syncedPatterns.find((p) => p.slug === item.slug)
      : snapshot.templates.find((t) => t.type === type && t.slug === item.slug)
  return site ? sha256(normalise(site.content)) : null
}

/** The keys of this plan already queued for clearing with the database copy the site has now. */
export function queuedKeys(
  plan: BakePlan,
  snapshot: SiteSnapshot,
  manifest: BakeManifest | null
): Set<string> {
  const pending = manifest?.environments[plan.environment]?.pendingClear ?? []
  const queued = new Map(pending.map((e) => [e.key, e.dbHash]))
  return new Set(
    plan.items
      .filter((i) => queued.has(i.key) && queued.get(i.key) === itemDbHash(i, snapshot))
      .map((i) => i.key)
  )
}
