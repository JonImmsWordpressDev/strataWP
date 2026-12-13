export type ItemKind = 'template' | 'part' | 'styles'
export type ItemStatus = 'in-step' | 'bake' | 'clear' | 'conflict' | 'skipped'
export type Basis = 'equal' | 'manifest' | 'first-contact'

export interface Classification {
  status: ItemStatus
  basis: Basis
  /** True only when basis is first-contact and status is bake or clear. */
  suggested: boolean
  /** One short phrase, e.g. "database changed since last bake". */
  reason: string
}
