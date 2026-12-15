/**
 * Performance Orchestrator
 */
import type { Plugin } from 'vite'
import type { PerformanceOptions } from '../types'
import { strataWPImages } from './images'

export function strataWPPerformance(options: PerformanceOptions = {}): Plugin[] {
  const plugins: Plugin[] = []

  // The old in-plugin critical CSS extractor could never run (it required an
  // optional dependency from an ESM build) and is gone; the option is ignored.
  if (options.criticalCSS) {
    console.warn(
      '⚠️  StrataWP: performance.criticalCSS is no longer supported and is ignored. Remove it from vite.config.ts.'
    )
  }

  // Image pipeline — ON by default.
  if (options.images !== false) {
    const imageOptions = typeof options.images === 'object' ? options.images : {}
    plugins.push(strataWPImages(imageOptions))
  }

  return plugins
}
