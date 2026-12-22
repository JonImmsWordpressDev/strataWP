const warned = new Set<string>()

/**
 * Wrap a public export so its first call in a process emits a Node
 * `DeprecationWarning` (silenced by `--no-deprecation`, like Node's own). The
 * wrapped function behaves exactly as before.
 */
export function deprecate<A extends unknown[], R>(
  fn: (...args: A) => R,
  name: string,
  instead: string
): (...args: A) => R {
  return (...args: A): R => {
    if (!warned.has(name)) {
      warned.add(name)
      process.emitWarning(
        `${name} is deprecated and will be removed in a future major release of @stratawp/vite-plugin. ${instead}`,
        { type: 'DeprecationWarning', code: 'STRATAWP_VITE_PLUGIN_DEPRECATED' }
      )
    }
    return fn(...args)
  }
}

/** Forget which warnings were emitted (tests only). */
export function resetDeprecationWarnings(): void {
  warned.clear()
}
