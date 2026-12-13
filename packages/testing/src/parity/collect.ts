import type { ParityElement, StyleSnapshot } from './types'

export const FRONT_SCOPE: string[] = ['.wp-block-post-content', 'main', 'body']
export const EDITOR_SCOPE: string[] = [
  '.wp-block-post-content',
  '.is-root-container',
  '.editor-styles-wrapper',
]
export const FRONT_TEMPLATE_SCOPE: string[] = ['body']
export const EDITOR_TEMPLATE_SCOPE: string[] = ['.editor-styles-wrapper', 'body']

/**
 * Reads computed styles for every parity element inside the first scope
 * selector that matches. Each element is the first visible match in the
 * scope (no display: none or opacity: 0 on it or an ancestor, and not
 * visibility: hidden), or null when no match is visible. Self-contained (no
 * references to module scope) so Playwright can serialise it for
 * page.evaluate.
 */
export function collectStyles(input: {
  scope: string[]
  side: 'front' | 'editor'
  elements: ParityElement[]
}): StyleSnapshot {
  let root: Element | null = null
  for (const selector of input.scope) {
    root = document.querySelector(selector)
    if (root) break
  }
  // Display and opacity are checked up the tree because display: none or
  // opacity: 0 on an ancestor does not show in the element's own computed
  // value. A fully transparent ancestor hides content that stays laid out,
  // such as a closed off-canvas drawer.
  const isVisible = (candidate: Element): boolean => {
    for (let node: Element | null = candidate; node; node = node.parentElement) {
      const style = window.getComputedStyle(node)
      if (style.display === 'none' || parseFloat(style.opacity) === 0) return false
    }
    return window.getComputedStyle(candidate).visibility !== 'hidden'
  }
  const snapshot: StyleSnapshot = {}
  for (const element of input.elements) {
    const selector = input.side === 'front' ? element.front : element.editor
    let target: Element | null = null
    if (root && selector === '') {
      target = root
    } else if (root) {
      for (const candidate of Array.from(root.querySelectorAll(selector))) {
        if (isVisible(candidate)) {
          target = candidate
          break
        }
      }
    }
    if (!target) {
      snapshot[element.key] = null
      continue
    }
    const computed = window.getComputedStyle(target)
    const values: Record<string, string> = {}
    for (const property of element.properties) {
      values[property] = computed.getPropertyValue(property)
    }
    snapshot[element.key] = values
  }
  return snapshot
}

/** Waits for web fonts, capped at five seconds. Self-contained for page.evaluate. */
export async function waitForFonts(): Promise<void> {
  await Promise.race([
    document.fonts.ready,
    new Promise<void>((resolve) => setTimeout(resolve, 5000)),
  ])
}

/**
 * Waits for running CSS animations and transitions to finish, capped at
 * `timeout` milliseconds (two seconds by default), so styles are read once
 * they have settled. A cancelled animation counts as finished. Self-contained
 * for page.evaluate.
 */
export async function waitForAnimations(timeout = 2000): Promise<void> {
  if (typeof document.getAnimations !== 'function') return
  const animations = document.getAnimations()
  if (animations.length === 0) return
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.all(animations.map((animation) => animation.finished.catch(() => undefined))),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeout)
    }),
  ])
  clearTimeout(timer)
}

/**
 * Names of the blocks the editor marks invalid (block validation failed).
 * Self-contained for page.evaluate; run it on the top-level editor page.
 */
export function collectInvalidBlocks(): string[] {
  const store = (
    window as unknown as {
      wp?: {
        data?: {
          select: (name: string) => {
            getClientIdsWithDescendants?: () => string[]
            getBlock?: (id: string) => { name: string; isValid: boolean } | null
          }
        }
      }
    }
  ).wp?.data?.select('core/block-editor')
  if (!store?.getClientIdsWithDescendants || !store.getBlock) return []
  const invalid: string[] = []
  for (const id of store.getClientIdsWithDescendants()) {
    const block = store.getBlock(id)
    if (block && block.isValid === false) invalid.push(block.name)
  }
  return invalid
}
