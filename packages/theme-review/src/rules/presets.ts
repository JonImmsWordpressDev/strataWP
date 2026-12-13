import { lineOf } from '../php'
import type { Rule, RuleResult } from '../types'

type Source = { path: [string, string]; defaults?: [string, string] }

/** Preset type, where its slugs are defined, and the flag that keeps WordPress's own. */
const SOURCES: Record<string, Source> = {
  color: { path: ['color', 'palette'], defaults: ['color', 'defaultPalette'] },
  gradient: { path: ['color', 'gradients'], defaults: ['color', 'defaultGradients'] },
  duotone: { path: ['color', 'duotone'], defaults: ['color', 'defaultDuotone'] },
  spacing: { path: ['spacing', 'spacingSizes'], defaults: ['spacing', 'defaultSpacingSizes'] },
  'font-size': { path: ['typography', 'fontSizes'], defaults: ['typography', 'defaultFontSizes'] },
  'font-family': { path: ['typography', 'fontFamilies'] },
  shadow: { path: ['shadow', 'presets'], defaults: ['shadow', 'defaultPresets'] },
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const dig = (settings: Record<string, unknown>, [group, key]: [string, string]): unknown => {
  const section = settings[group]
  return isObject(section) ? section[key] : undefined
}

/** Slugs of one preset list: a plain array, or an object of origin to array. */
function slugsOf(list: unknown): string[] {
  const entries = Array.isArray(list)
    ? list
    : isObject(list)
      ? Object.values(list).flatMap((value) => (Array.isArray(value) ? value : []))
      : []
  return entries.flatMap((entry) =>
    isObject(entry) && typeof entry.slug === 'string' ? [entry.slug] : []
  )
}

/**
 * The slugs theme.json defines for each preset type, from the root settings
 * and every `settings.blocks.*`. A type whose WordPress defaults are not
 * switched off maps to `null`: WordPress adds slugs a static check can't see.
 */
export function definedPresetSlugs(themeJson: unknown): Map<string, Set<string> | null> {
  const result = new Map<string, Set<string> | null>()
  const settings = isObject(themeJson) && isObject(themeJson.settings) ? themeJson.settings : {}
  const scopes: Record<string, unknown>[] = [settings]
  if (isObject(settings.blocks)) {
    for (const block of Object.values(settings.blocks)) if (isObject(block)) scopes.push(block)
  }

  for (const [type, source] of Object.entries(SOURCES)) {
    if (source.defaults && dig(settings, source.defaults) !== false) {
      result.set(type, null)
      continue
    }
    result.set(type, new Set(scopes.flatMap((scope) => slugsOf(dig(scope, source.path)))))
  }
  return result
}

const MARKUP = /^(patterns\/.+\.php|templates\/.+\.html|parts\/.+\.html|styles\/.+\.json)$/

export const THEME_014: Rule = {
  id: 'THEME-014',
  description: 'markup only references presets that theme.json defines',
  severity: 'warning',
  appliesTo: ['block', 'hybrid'],
  check(ctx) {
    let themeJson: unknown
    try {
      themeJson = JSON.parse(ctx.read('theme.json') ?? '')
    } catch {
      return []
    }
    const defined = definedPresetSlugs(themeJson)
    const findings: RuleResult[] = []

    for (const file of ctx.files.filter((f) => MARKUP.test(f))) {
      const source = ctx.read(file) ?? ''
      for (const match of source.matchAll(/var:preset\|([a-z-]+)\|([a-z0-9-]+)/g)) {
        const [, type, slug] = match
        const known = defined.get(type)
        if (!known || known.has(slug)) continue
        const list = [...known].join(', ') || 'none'
        findings.push({
          message: `Unknown ${type} preset "${slug}"; theme.json defines: ${list}`,
          file,
          line: lineOf(source, match.index ?? 0),
        })
      }
    }
    return findings
  },
}
