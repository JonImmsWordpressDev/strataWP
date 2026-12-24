import { normalise, sha256 } from './hash'
import type { ManifestItem } from './manifest'
import type { Classification } from './types'

export interface ClassifyInput {
  dbContent: string
  dbModifiedGmt: string // ISO 8601 with a Z or ±hh:mm offset
  fileContent: string | null // null: no theme file
  fileCommittedAt: string | null // ISO 8601 with a Z or ±hh:mm offset; null: no commit, or uncommitted changes
  manifestItem?: ManifestItem
  /** True while the database copy waits in the manifest's `pendingClear`. */
  clearQueued?: boolean
  dbHash?: string // override, used for styles
  fileHash?: string | null // override, used for styles
}

function result(
  status: Classification['status'],
  basis: Classification['basis'],
  reason: string
): Classification {
  const suggested = basis === 'first-contact' && (status === 'bake' || status === 'clear')
  return { status, basis, suggested, reason }
}

export function classifyItem(input: ClassifyInput): Classification {
  const { dbContent, fileContent, manifestItem } = input

  // A dbHash override (styles) means the contents are not comparable text. A fileHash override
  // alone (patterns, hashed with their header) still compares the contents.
  if (
    input.dbHash === undefined &&
    fileContent !== null &&
    normalise(dbContent) === normalise(fileContent)
  ) {
    return result('in-step', 'equal', 'database and file match')
  }

  if (manifestItem) {
    const dbHash = input.dbHash ?? sha256(normalise(dbContent))
    const fileHash =
      input.fileHash !== undefined
        ? input.fileHash
        : fileContent === null
          ? null
          : sha256(normalise(fileContent))
    const dbChanged = dbHash !== manifestItem.dbHash
    const fileChanged = fileHash !== manifestItem.fileHash

    if (dbChanged && fileChanged)
      return result('conflict', 'manifest', 'both changed since last bake')
    if (dbChanged) return result('bake', 'manifest', 'database changed since last bake')
    if (fileChanged) return result('clear', 'manifest', 'file changed since last bake')
    if (manifestItem.resolution === 'skip')
      return result('skipped', 'manifest', 'skipped at last bake')
    // The file was kept over this copy and the copy was cleared, so a copy that is here again was
    // saved or restored since, and it still differs from the file.
    if (manifestItem.resolution === 'clear' && !input.clearQueued)
      return result('conflict', 'manifest', 'database copy is back since it was cleared')
    return result('in-step', 'manifest', 'unchanged since last bake')
  }

  if (fileContent === null) return result('bake', 'first-contact', 'new in the Site Editor')
  if (input.fileCommittedAt === null) {
    return result('conflict', 'first-contact', 'file has no commit date')
  }

  const hasOffset = (iso: string) => /(Z|[+-]\d{2}:?\d{2})$/i.test(iso.trim())
  const dbTime = hasOffset(input.dbModifiedGmt) ? Date.parse(input.dbModifiedGmt) : NaN
  const fileTime = hasOffset(input.fileCommittedAt) ? Date.parse(input.fileCommittedAt) : NaN
  if (Number.isNaN(dbTime) || Number.isNaN(fileTime)) {
    return result('conflict', 'first-contact', 'a date could not be read')
  }
  if (dbTime > fileTime)
    return result('bake', 'first-contact', 'database copy is newer than the file commit')
  if (dbTime < fileTime)
    return result('clear', 'first-contact', 'database copy is older than the file commit')
  return result('conflict', 'first-contact', 'database and file changed at the same time')
}
