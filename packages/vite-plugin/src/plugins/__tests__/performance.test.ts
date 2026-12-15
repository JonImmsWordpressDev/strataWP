import { describe, it, expect, vi } from 'vitest'
import { strataWPPerformance } from '../performance'

describe('strataWPPerformance defaults', () => {
  it('includes the images plugin and not the removed orphaned generators', () => {
    const names = strataWPPerformance().map((p) => p.name)
    expect(names).toContain('stratawp:images')
    expect(names).not.toContain('stratawp:preload')
    expect(names).not.toContain('stratawp:lazy-loading')
  })

  it('never adds the removed critical-css plugin, and warns when the option is set', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(strataWPPerformance().map((p) => p.name)).not.toContain('stratawp:critical-css')
    expect(warn).not.toHaveBeenCalled()

    const names = strataWPPerformance({ criticalCSS: true }).map((p) => p.name)
    expect(names).not.toContain('stratawp:critical-css')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('criticalCSS'))
    warn.mockRestore()
  })
})
