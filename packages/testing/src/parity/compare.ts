import { normalizeValue } from './normalize'
import type { Mismatch, ParityProperty, StyleSnapshot } from './types'

type Styles = Partial<Record<ParityProperty, string>>

const keysOf = (front: StyleSnapshot, editor: StyleSnapshot): string[] => [
  ...new Set([...Object.keys(front), ...Object.keys(editor)]),
]

function sharedProperties(front: Styles, editor: Styles): ParityProperty[] {
  return (Object.keys(front) as ParityProperty[]).filter(
    (p) => front[p] !== undefined && editor[p] !== undefined
  )
}

/** Compares two snapshots and returns one mismatch per differing property. */
export function compareSnapshots(
  page: string,
  front: StyleSnapshot,
  editor: StyleSnapshot
): Mismatch[] {
  const mismatches: Mismatch[] = []
  for (const element of keysOf(front, editor)) {
    const f = front[element] ?? null
    const e = editor[element] ?? null
    if (!f && !e) continue
    if (!f || !e) {
      mismatches.push({
        page,
        element,
        property: 'missing',
        front: f ? 'present' : null,
        editor: e ? 'present' : null,
      })
      continue
    }
    for (const property of sharedProperties(f, e)) {
      const fv = normalizeValue(property, f[property] as string)
      const ev = normalizeValue(property, e[property] as string)
      if (fv !== ev) mismatches.push({ page, element, property, front: fv, editor: ev })
    }
  }
  return mismatches
}

/**
 * Counts checks made: each element-property pair with a value on both sides,
 * plus one missing check per element present on at least one side.
 */
export function countChecked(front: StyleSnapshot, editor: StyleSnapshot): number {
  let checked = 0
  for (const element of keysOf(front, editor)) {
    const f = front[element] ?? null
    const e = editor[element] ?? null
    if (!f && !e) continue
    checked += 1
    if (f && e) checked += sharedProperties(f, e).length
  }
  return checked
}

/** One validity mismatch per block the editor reports as invalid. */
export function validityMismatches(page: string, invalidBlocks: string[]): Mismatch[] {
  return invalidBlocks.map((name) => ({
    page,
    element: `block:${name}`,
    property: 'validity',
    front: 'valid',
    editor: 'invalid',
  }))
}
