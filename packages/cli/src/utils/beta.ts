import fs from 'fs-extra'
import path from 'path'

/** Features that are beta: new, with no users outside the project yet. */
export type BetaFeature = 'bake' | 'deploy' | 'sync' | 'headless'

export const BETA_REPORT_URL = 'https://github.com/JonImmsWordpressDev/StrataWP/issues'

/** Where a theme records which beta notices it has shown, relative to the theme folder. */
export const BETA_STATE_FILE = path.join('.stratawp', 'beta-notices.json')

const FEATURE_LABEL: Record<BetaFeature, string> = {
  bake: 'stratawp bake',
  deploy: 'stratawp deploy',
  sync: 'stratawp sync',
  headless: 'The headless frontend',
}

/** The beta feature a CLI command belongs to, or null for a stable command. */
export function betaFeatureFor(commandName: string): BetaFeature | null {
  const group = commandName.split(':')[0]
  if (group === 'bake') return 'bake'
  if (group === 'deploy' || group === 'rollback') return 'deploy'
  if (group === 'sync') return 'sync'
  return null
}

export function betaNoticeLine(feature: BetaFeature): string {
  return `${FEATURE_LABEL[feature]} is beta: report problems at ${BETA_REPORT_URL}`
}

function isThemeDirectorySync(dir: string): boolean {
  const stylePath = path.join(dir, 'style.css')
  if (!fs.pathExistsSync(stylePath)) return false
  const head = fs.readFileSync(stylePath, 'utf-8').slice(0, 8192)
  return /^[ \t/*#@]*Theme Name:[ \t]*\S/im.test(head)
}

function readShown(file: string): string[] {
  try {
    const data = fs.readJsonSync(file) as { shown?: unknown }
    return Array.isArray(data?.shown) ? data.shown.filter((s) => typeof s === 'string') : []
  } catch {
    return []
  }
}

/**
 * Print the beta notice for `feature` on stderr (stdout stays clean for --json output), once per
 * theme: the theme's `.stratawp/beta-notices.json` remembers it. Outside a theme folder there is
 * nowhere to remember it, so it prints every time. Returns whether it printed.
 */
export function showBetaNotice(
  feature: BetaFeature,
  dir: string = process.cwd(),
  write: (line: string) => void = (line) => process.stderr.write(`${line}\n`)
): boolean {
  if (!isThemeDirectorySync(dir)) {
    write(betaNoticeLine(feature))
    return true
  }
  const file = path.join(dir, BETA_STATE_FILE)
  const shown = readShown(file)
  if (shown.includes(feature)) return false
  write(betaNoticeLine(feature))
  try {
    fs.outputJsonSync(file, { shown: [...shown, feature] }, { spaces: 2 })
  } catch {
    // A read-only theme folder just sees the notice again next time.
  }
  return true
}
