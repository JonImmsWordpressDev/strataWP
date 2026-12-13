export type ParityProperty =
  | 'font-family'
  | 'font-size'
  | 'font-weight'
  | 'line-height'
  | 'color'
  | 'background-color'
  | 'max-width'
  | 'padding-top'
  | 'padding-right'
  | 'padding-bottom'
  | 'padding-left'
  | 'border-top-width'
  | 'border-bottom-width'

export interface ParityElement {
  key: string
  /** Selector on the front end, relative to the scope. '' is the scope itself. */
  front: string
  /** Selector in the editor canvas, relative to the scope. '' is the scope itself. */
  editor: string
  properties: ParityProperty[]
}

/** Computed styles keyed by element key; null means the element was not found. */
export type StyleSnapshot = Record<string, Partial<Record<ParityProperty, string>> | null>

export interface Mismatch {
  page: string
  element: string
  property: ParityProperty | 'missing' | 'validity'
  front: string | null
  editor: string | null
}

export interface ParityPageResult {
  page: string
  checked: number
  mismatches: Mismatch[]
}

export interface ParityReport {
  theme: string
  wordpress: string
  pages: number
  checked: number
  mismatched: number
  byProperty: Record<string, number>
  results: ParityPageResult[]
}
