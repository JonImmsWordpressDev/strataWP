import path from 'path'
import { fileURLToPath } from 'url'

/**
 * Test helpers for reading theme stylesheets without a Sass compiler.
 * Shared by the style consistency and drift tests.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(__dirname, '..', '..', '..', '..')

const THEMES = ['basic-theme', 'advanced-theme', 'store-theme']

/** The six themes: the three examples and their bundled template twins. */
export const THEME_DIRS: Array<{ label: string; theme: string; dir: string }> = THEMES.flatMap(
  (theme) =>
    [
      path.join(repoRoot, 'examples', theme),
      path.join(repoRoot, 'packages', 'cli', 'templates', theme),
    ].map((dir) => ({ label: path.relative(repoRoot, dir), theme, dir }))
)

/** Index just past the string that opens at `start`, honouring backslash escapes. */
function skipString(text: string, start: number): number {
  const quote = text[start]
  let i = start + 1
  while (i < text.length && text[i] !== quote) {
    i += text[i] === '\\' ? 2 : 1
  }
  return i + 1
}

/**
 * Removes `/* *\/` and `//` comments, leaving strings alone. A `//` right
 * after a `:` is kept, so unquoted URLs such as `url(https://…)` survive.
 */
export function stripComments(scss: string): string {
  let out = ''
  let i = 0
  while (i < scss.length) {
    const char = scss[i]
    if (char === '"' || char === "'") {
      const end = skipString(scss, i)
      out += scss.slice(i, end)
      i = end
    } else if (char === '/' && scss[i + 1] === '*') {
      const end = scss.indexOf('*/', i + 2)
      i = end === -1 ? scss.length : end + 2
    } else if (char === '/' && scss[i + 1] === '/' && scss[i - 1] !== ':') {
      const end = scss.indexOf('\n', i)
      i = end === -1 ? scss.length : end
    } else {
      out += char
      i++
    }
  }
  return out
}

/** Splits on commas that are not inside parentheses or strings. */
export function splitTopLevel(list: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  let i = 0
  while (i < list.length) {
    const char = list[i]
    if (char === '"' || char === "'") {
      const end = skipString(list, i)
      current += list.slice(i, end)
      i = end
      continue
    }
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
    i++
  }
  parts.push(current)
  return parts.map((part) => part.replace(/\s+/g, ' ').trim()).filter((part) => part !== '')
}

/** Index of the `}` that closes the `{` at `open` (strings are skipped). */
function matchingBrace(text: string, open: number): number {
  let depth = 0
  let i = open
  while (i < text.length) {
    const char = text[i]
    if (char === '"' || char === "'") {
      i = skipString(text, i)
      continue
    }
    if (char === '{') depth++
    if (char === '}') {
      depth--
      if (depth === 0) return i
    }
    i++
  }
  return text.length
}

/** Property names declared directly in a rule body (nested rules are skipped). */
function declaredProps(body: string): string[] {
  const props: string[] = []
  let segment = ''
  let i = 0
  const flush = () => {
    const match = /^\s*(-{0,2}[a-zA-Z][\w-]*)\s*:/.exec(segment)
    if (match) props.push(match[1].toLowerCase())
    segment = ''
  }
  while (i < body.length) {
    const char = body[i]
    if (char === '"' || char === "'") {
      const end = skipString(body, i)
      segment += body.slice(i, end)
      i = end
    } else if (char === '{') {
      // A nested rule or at-rule: its prelude is not a declaration.
      i = matchingBrace(body, i) + 1
      segment = ''
    } else if (char === ';') {
      flush()
      i++
    } else {
      segment += char
      i++
    }
  }
  flush()
  return props
}

/**
 * The top-level rules of a stylesheet: the selectors before each `{` at
 * depth 0 (split on top-level commas), the properties declared at depth 1
 * and the raw body. `@media` blocks are read as if their rules were at
 * depth 0. Other at-rules (`@font-face`, `@keyframes`, `@include`…) and
 * statements such as `@use 'base';` are skipped.
 */
export function topLevelRules(
  scss: string
): Array<{ selectors: string[]; props: string[]; body: string }> {
  const text = stripComments(scss)
  const rules: Array<{ selectors: string[]; props: string[]; body: string }> = []
  let prelude = ''
  let i = 0
  while (i < text.length) {
    const char = text[i]
    if (char === '"' || char === "'") {
      const end = skipString(text, i)
      prelude += text.slice(i, end)
      i = end
    } else if (char === ';') {
      prelude = ''
      i++
    } else if (char === '}') {
      // Stray closing brace (unbalanced input): start over.
      prelude = ''
      i++
    } else if (char === '{') {
      const close = matchingBrace(text, i)
      const body = text.slice(i + 1, close)
      const head = prelude.trim()
      if (/^@media\b/.test(head)) {
        rules.push(...topLevelRules(body))
      } else if (!head.startsWith('@') && head !== '') {
        rules.push({ selectors: splitTopLevel(head), props: declaredProps(body), body })
      }
      prelude = ''
      i = close + 1
    } else {
      prelude += char
      i++
    }
  }
  return rules
}

/**
 * The inner text of every balanced `:where(…)` group in a selector,
 * outermost first.
 */
export function whereGroups(selector: string): string[] {
  const groups: string[] = []
  let from = 0
  for (;;) {
    const start = selector.indexOf(':where(', from)
    if (start === -1) return groups
    const open = start + ':where'.length
    let depth = 0
    let close = open
    for (; close < selector.length; close++) {
      if (selector[close] === '(') depth++
      if (selector[close] === ')' && --depth === 0) break
    }
    groups.push(selector.slice(open + 1, close))
    from = open + 1
  }
}
