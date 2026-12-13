import type { Reference } from './references'
import type { BakePlan, PlanItem } from './plan'

const ACTIONS: Record<string, string> = {
  bake: 'bake',
  clear: 'clear',
  conflict: 'CONFLICT',
  skipped: 'skip',
}

function day(iso: string | null): string {
  return iso ? iso.slice(0, 10) : 'no commit date'
}

function fixNote(ref: Reference): string {
  switch (ref.kind) {
    case 'menu':
      return `${ref.detail} to inline`
    case 'part-theme-attr':
      return 'part theme attribute to remove'
    default:
      return 'site URL to make relative'
  }
}

function flagNote(ref: Reference): string {
  switch (ref.kind) {
    case 'image':
      return `${ref.detail} from the media library`
    case 'uploads-url':
      return `uploads URL ${ref.detail}`
    case 'remote-url':
      return `remote URL ${ref.detail}`
    case 'synced-pattern':
      return `synced ${ref.detail}`
    default:
      return `${ref.detail} only exists on this site`
  }
}

/** Plain text, no colours, so it is stable for snapshots. */
export function formatPlanText(plan: BakePlan): string {
  const lines: string[] = [`Bake plan for ${plan.environment} (theme ${plan.theme})`, '']
  const shown = plan.items.filter((i) => i.classification.status !== 'in-step')
  const inStep = plan.items.length - shown.length

  const fileWidth = Math.max(0, ...shown.map((i) => i.file.length))
  const reasonWidth = Math.max(0, ...shown.map((i) => i.classification.reason.length))

  for (const item of shown) {
    lines.push(...itemLines(item, fileWidth, reasonWidth))
  }
  if (inStep > 0) lines.push(`${inStep} in step`)

  for (const p of plan.notBaked) {
    lines.push(`synced pattern "${p.title}" → not baked (synced pattern)`)
  }
  for (const t of plan.otherThemes) {
    lines.push(`${t.type} ${t.slug} (theme ${t.theme}) → other theme, ignored`)
  }
  for (const m of plan.openMenus) {
    const where = m.inlinedInto.length ? m.inlinedInto.join(', ') : 'a theme file'
    lines.push(
      `menu ${m.id} "${m.title}" (inlined into ${where}): menu edited since it was inlined; ` +
        "bake can't refresh it yet. Edit the part in the Site Editor, then re-run bake."
    )
  }
  if (plan.openFlags.length > 0) {
    lines.push('Open flags (still site-specific in the theme):')
    for (const f of plan.openFlags) lines.push(`  ${f.file} line ${f.line}: ${f.kind} ${f.detail}`)
  }
  if (plan.styleVariation) lines.push(`style variation "${plan.styleVariation}" was active`)
  if (plan.fonts.needed.length > 0) {
    lines.push('Fonts to copy:')
    for (const f of plan.fonts.needed) lines.push(`  ${f}`)
  }
  if (plan.fonts.unused.length > 0) {
    lines.push('Unused installed fonts:')
    for (const f of plan.fonts.unused) lines.push(`  ${f}`)
  }
  for (const w of plan.warnings) lines.push(`Warning: ${w}`)

  lines.push('', `Drift: ${plan.driftCount} item(s) differ from the theme.`)
  return lines.join('\n') + '\n'
}

function itemLines(item: PlanItem, fileWidth: number, reasonWidth: number): string[] {
  const c = item.classification
  let line = `${item.file.padEnd(fileWidth)}  ${c.reason.padEnd(reasonWidth)}  → ${ACTIONS[c.status] ?? c.status}`
  if (c.suggested) {
    line += ` (suggested, first contact: database ${day(item.dbModifiedGmt)}, file ${day(item.fileCommittedAt)})`
  }
  if (item.plugin) line += ` (plugin template (${item.plugin}))`
  const notes = [...new Set(item.references.filter((r) => r.fixable).map(fixNote))]
  for (const id of item.refreshMenus ?? []) notes.push(`refresh menu ${id}`)
  if (notes.length) line += ` (${notes.join(', ')})`
  const out = [line]
  for (const ref of item.references.filter((r) => !r.fixable)) {
    out.push(`    ⚑ ${flagNote(ref)} (line ${ref.line})`)
  }
  return out
}
