import type { Reference } from './references'
import { overridingItems } from './in-step'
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

/**
 * Plain text, no colours, so it is stable for snapshots. `queued` holds the keys already queued
 * for clearing (`queuedKeys`), so the plan does not ask for another bake of them.
 */
export function formatPlanText(plan: BakePlan, queued: ReadonlySet<string> = new Set()): string {
  const lines: string[] = [`Bake plan for ${plan.environment} (theme ${plan.theme})`, '']
  const shown = plan.items.filter((i) => i.classification.status !== 'in-step')
  const inStep = plan.items.length - shown.length

  const fileWidth = Math.max(0, ...shown.map((i) => i.file.length))
  const reasonWidth = Math.max(0, ...shown.map((i) => i.classification.reason.length))

  for (const item of shown) {
    lines.push(...itemLines(item, fileWidth, reasonWidth))
  }
  if (inStep > 0) lines.push(`${inStep} in step`)
  const overriding = overridingItems(plan)
  if (overriding.length > 0) {
    lines.push(
      'In step, but the site uses its own copy of these, so later edits to the files will not show ' +
        'until it is cleared:'
    )
    for (const item of overriding) {
      const next = queued.has(item.key)
        ? 'queued for clearing'
        : `run stratawp bake ${plan.environment} to queue it for clearing`
      lines.push(`  ${item.file}  → ${next}`)
    }
    lines.push(`Once the site has these files, run stratawp bake:clear ${plan.environment}.`)
  }

  for (const p of plan.notBaked) {
    const label = p.kind === 'unsynced-pattern' ? 'pattern' : 'synced pattern'
    lines.push(`${label} "${p.title}" → not baked: ${p.reason}`)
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
  if (item.tokenFiles?.length) notes.push(`presets → ${item.tokenFiles.join(', ')}`)
  if (notes.length) line += ` (${notes.join(', ')})`
  const out = [line]
  for (const ref of item.references.filter((r) => !r.fixable)) {
    out.push(`    ⚑ ${flagNote(ref)} (line ${ref.line})`)
  }
  for (const c of item.tokenConflicts ?? []) {
    out.push(`    ⚑ token ${c.path} (${c.file}): ${c.reason}`)
  }
  return out
}

const COMMENT_STATUS: Record<string, string> = {
  conflict: '**conflict**',
  bake: 'needs bake',
  clear: 'needs clear',
  skipped: 'skipped',
}

const COMMENT_ORDER = ['conflict', 'bake', 'clear', 'skipped']

/** The hidden first line that lets a workflow find and update its own comment. */
export function planCommentMarker(environment: string, theme: string): string {
  return `<!-- stratawp-bake-plan:${environment}:${theme} -->`
}

/** Text from the site in a table cell: no line breaks, pipes or backticks that end the cell or code span. */
function cell(text: string): string {
  return text
    .replace(/[\r\n]+/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/`/g, "'")
}

/** The number of plan items with each status, including in-step. */
export function countPlanStatuses(plan: BakePlan): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const item of plan.items) {
    const s = item.classification.status
    counts[s] = (counts[s] ?? 0) + 1
  }
  return counts
}

/**
 * A pull request comment summarising a plan: one row per item that is not
 * in step (conflicts first), then the notes a reviewer should see. Markdown,
 * stable for snapshots.
 */
export function formatPlanComment(plan: BakePlan): string {
  const counts = countPlanStatuses(plan)
  const inStep = counts['in-step'] ?? 0
  const lines: string[] = [
    planCommentMarker(plan.environment, plan.theme),
    `### Site Editor drift: \`${cell(plan.environment)}\``,
    '',
    `Theme \`${cell(plan.theme)}\` on ${cell(plan.site.homeUrl)} (WordPress ${cell(plan.site.wpVersion)}).`,
    '',
  ]

  const shown = plan.items
    .filter((i) => i.classification.status !== 'in-step')
    .sort(
      (a, b) =>
        COMMENT_ORDER.indexOf(a.classification.status) -
          COMMENT_ORDER.indexOf(b.classification.status) || a.file.localeCompare(b.file)
    )

  if (shown.length === 0) {
    lines.push(`No drift: the Site Editor matches the theme files (${inStep} in step).`)
  } else {
    const parts = COMMENT_ORDER.filter((s) => counts[s]).map(
      (s) => `${counts[s]} ${COMMENT_STATUS[s].replace(/\*/g, '')}`
    )
    lines.push(
      `**${shown.length} item(s) differ from the theme:** ${parts.join(', ')}. ${inStep} in step.`,
      '',
      '| File | Status | Why |',
      '| --- | --- | --- |'
    )
    for (const item of shown) {
      const c = item.classification
      let why = c.reason
      if (c.suggested) why += ' (suggested)'
      const flags = item.references.filter((r) => !r.fixable).length
      if (flags > 0) why += `, ${flags} site-specific reference(s)`
      lines.push(
        `| \`${cell(item.file)}\` | ${COMMENT_STATUS[c.status] ?? c.status} | ${cell(why)} |`
      )
    }
  }

  const notes: string[] = []
  for (const p of plan.notBaked) {
    const label = p.kind === 'unsynced-pattern' ? 'Pattern' : 'Synced pattern'
    notes.push(`${label} "${cell(p.title)}" is not baked: ${cell(p.reason)}.`)
  }
  for (const m of plan.openMenus) {
    notes.push(`Menu ${m.id} "${cell(m.title)}" was edited since it was inlined.`)
  }
  for (const f of plan.openFlags) {
    notes.push(`Open flag in \`${cell(f.file)}\` line ${f.line}: ${cell(f.kind)} ${cell(f.detail)}`)
  }
  if (plan.fonts.needed.length > 0) {
    notes.push(`${plan.fonts.needed.length} font file(s) to copy into the theme.`)
  }
  for (const w of plan.warnings) notes.push(`Warning: ${cell(w)}`)
  if (notes.length > 0) {
    lines.push('', ...notes.map((n) => `- ${n}`))
  }

  if (shown.length > 0) {
    lines.push(
      '',
      `Run \`stratawp bake:plan ${plan.environment}\` in the theme for details, then \`stratawp bake ${plan.environment}\` to bring the edits into the theme.`
    )
  }
  return lines.join('\n') + '\n'
}
