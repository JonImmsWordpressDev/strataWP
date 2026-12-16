/**
 * Global Styles preset changes in a theme whose design tokens own the preset lists: the
 * changes go to the token files, and theme.json is regenerated from them. Pure.
 */
import { generateFromTokens, parseTokenFiles, writeBackPresets } from '../tokens'
import type { TokenDiagnostic, TokenFile, WriteBackConflict } from '../tokens'
import { parseThemeJson } from '../utils/theme-json-edit'
import { mergeGlobalStyles } from './merge-styles'
import type { UserStyles } from './styles'
import type { FileWrite } from './write'

export interface TokensBakeReport {
  /** Token files written, with their new text. */
  writes: FileWrite[]
  /** Dotted token paths changed, added or removed. */
  changed: string[]
  /** Changes not written back. theme.json keeps the token's value, so the plan lists them again. */
  conflicts: WriteBackConflict[]
  /** Contrast and core-slug warnings on the regenerated presets. */
  warnings: TokenDiagnostic[]
  /** Set when nothing could be written back (broken token files). */
  error: string | null
}

export const EMPTY_TOKENS_REPORT: TokensBakeReport = {
  writes: [],
  changed: [],
  conflicts: [],
  warnings: [],
  error: null,
}

const errorText = (diagnostics: TokenDiagnostic[]) =>
  diagnostics
    .filter((d) => d.level === 'error')
    .map((d) => (d.file ? `${d.file}: ${d.message}` : d.message))
    .join('; ')

/**
 * Write the token-owned preset changes from `before` to `after` (theme.json texts) back to
 * the token files, then regenerate `after` from them. Lists the tokens do not own stay as
 * `after` has them. When the token files have errors, nothing is written back and theme.json
 * keeps `after`.
 */
export function bakeIntoTokens(
  before: string,
  after: string,
  files: TokenFile[]
): { themeJson: string; report: TokensBakeReport } {
  if (files.length === 0 || before === after) {
    return { themeJson: after, report: EMPTY_TOKENS_REPORT }
  }
  const parsed = parseTokenFiles(files)
  const broken = errorText(parsed.diagnostics)
  if (broken) {
    return {
      themeJson: after,
      report: {
        ...EMPTY_TOKENS_REPORT,
        error: `the token files have errors, so no preset was written back to them: ${broken}`,
      },
    }
  }

  const back = writeBackPresets(files, parseThemeJson(before), parseThemeJson(after))
  if (back.files.length === 0 && back.conflicts.length === 0) {
    return { themeJson: after, report: EMPTY_TOKENS_REPORT }
  }
  const next = files.map((f) => back.files.find((b) => b.path === f.path) ?? f)
  const generated = generateFromTokens(after, next)
  const failed = errorText(generated.diagnostics)
  if (failed) {
    return {
      themeJson: after,
      report: {
        ...EMPTY_TOKENS_REPORT,
        error: `writing the presets back would break the token files, so none was written: ${failed}`,
      },
    }
  }
  return {
    themeJson: generated.themeJson,
    report: {
      writes: back.files.map((f) => ({ relPath: f.path, content: f.text })),
      changed: back.changed,
      conflicts: back.conflicts,
      warnings: generated.diagnostics.filter((d) => d.level === 'warning'),
      error: null,
    },
  }
}

/**
 * The token files a styles bake would write, and the conflicts it would report, for `bake:plan`.
 * Empty when the theme has no token files, theme.json cannot take the merge, or the token-owned
 * lists would not change.
 */
export function tokenTargets(
  themeJson: string,
  user: UserStyles,
  files: TokenFile[]
): { files: string[]; conflicts: WriteBackConflict[] } {
  if (files.length === 0) return { files: [], conflicts: [] }
  let merged: string
  try {
    merged = mergeGlobalStyles(themeJson, user).themeJson
  } catch {
    return { files: [], conflicts: [] }
  }
  const { report } = bakeIntoTokens(themeJson, merged, files)
  return { files: report.writes.map((w) => w.relPath), conflicts: report.conflicts }
}
