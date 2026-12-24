import { overridingItems } from './in-step'
import type { BakePlan, PlanItem } from './plan'
import type { Resolution } from './prepare'

export type Ask =
  | { kind: 'confirm'; item: PlanItem; message: string } // answer: boolean
  | { kind: 'conflict'; item: PlanItem; message: string } // answer: 'bake' | 'clear' | 'skip' | 'show'
export type Asker = (q: Ask) => Promise<boolean | 'bake' | 'clear' | 'skip' | 'show'>

export interface DecideOptions {
  yesToSafe: boolean
  acceptSuggested: boolean
  interactive: boolean
  /**
   * Keys already queued for clearing (`queuedKeys`). When given, an in-step item whose database
   * copy still overrides the file and is not queued is offered for clearing.
   */
  queued?: ReadonlySet<string>
  /** Prints the database and file versions of an item, for the `show` answer. */
  showBoth: (item: PlanItem) => Promise<void>
}

export interface Decided {
  decisions: Map<string, Resolution>
  unresolved: string[]
  /** True when an aborted or invalid answer stopped asking (Ctrl-C). */
  stopped: boolean
}

/** The most `show` answers accepted for one item before it is treated as unresolved. */
const MAX_SHOWS = 10

const CHOICES = ['bake', 'clear', 'skip']

/** Asks, and returns undefined when the asker throws or answers with the wrong shape. */
async function askSafely<T extends boolean | string>(
  ask: Asker,
  q: Ask,
  valid: (a: unknown) => a is T
): Promise<T | undefined> {
  try {
    const answer = await ask(q)
    return valid(answer) ? answer : undefined
  } catch {
    return undefined
  }
}

const isBool = (a: unknown): a is boolean => typeof a === 'boolean'
const isChoice = (a: unknown): a is Resolution | 'show' =>
  typeof a === 'string' && (a === 'show' || CHOICES.includes(a))

/**
 * Turns a plan into per-item resolutions. Items are decided in plan order.
 * An item left without a decision is listed in `unresolved`, except an in-step one: nothing
 * differs there, so its clear is only an offer. If the asker throws
 * or answers with something unexpected (Ctrl-C in prompts returns undefined),
 * asking stops: this item and every later item that needs a decision go to
 * `unresolved`, and what was decided before is kept.
 */
export async function decideResolutions(
  plan: BakePlan,
  opts: DecideOptions,
  ask: Asker
): Promise<Decided> {
  const decisions = new Map<string, Resolution>()
  const unresolved: string[] = []
  let stopped = false
  const offered = new Set(
    opts.queued
      ? overridingItems(plan)
          .map((i) => i.key)
          .filter((key) => !opts.queued?.has(key))
      : []
  )

  for (const item of plan.items) {
    const { status, suggested, reason } = item.classification
    if (offered.has(item.key) && !stopped) {
      if (opts.yesToSafe) {
        decisions.set(item.key, 'clear')
      } else if (opts.interactive) {
        const message =
          `${item.file}: same as the site's own copy, which hides later edits to the file. ` +
          'Queue that copy for clearing?'
        const answer = await askSafely(ask, { kind: 'confirm', item, message }, isBool)
        if (answer === undefined) stopped = true
        else if (answer) decisions.set(item.key, 'clear')
      }
      continue
    }
    if (status === 'in-step' || status === 'skipped') continue

    if (stopped) {
      unresolved.push(item.key)
      continue
    }

    if (status === 'conflict') {
      if (!opts.interactive) {
        unresolved.push(item.key)
        continue
      }
      const message = `${item.file}: ${reason}. Bake the database copy, clear it, or skip?`
      let shows = 0
      for (;;) {
        const answer = await askSafely(ask, { kind: 'conflict', item, message }, isChoice)
        if (answer === undefined) {
          stopped = true
          unresolved.push(item.key)
          break
        }
        if (answer !== 'show') {
          decisions.set(item.key, answer)
          break
        }
        await opts.showBoth(item)
        shows++
        if (shows >= MAX_SHOWS) {
          unresolved.push(item.key)
          break
        }
      }
      continue
    }

    // status is 'bake' or 'clear'
    const action: Resolution = status === 'bake' ? 'bake' : 'clear'
    const covered = suggested ? opts.acceptSuggested : opts.yesToSafe
    if (covered) {
      decisions.set(item.key, action)
      continue
    }
    if (!opts.interactive) {
      unresolved.push(item.key)
      continue
    }
    const message = suggested
      ? `${item.file}: ${reason}. Suggested: ${action}. Apply?`
      : `${item.file}: ${reason}. ${action === 'bake' ? 'Bake' : 'Clear'} it?`
    const answer = await askSafely(ask, { kind: 'confirm', item, message }, isBool)
    if (answer === undefined) {
      stopped = true
      unresolved.push(item.key)
      continue
    }
    decisions.set(item.key, answer ? action : 'skip')
  }

  return { decisions, unresolved, stopped }
}
