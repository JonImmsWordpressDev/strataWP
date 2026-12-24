/**
 * Main theme JavaScript: the site-wide entry point.
 *
 * Links to a heading or section on the same page need no script. The browser
 * scrolls to the target and moves keyboard focus with it, and _reset.scss makes
 * the scroll smooth.
 */

// Import styles
import '../scss/main.scss'

// Hot Module Replacement (HMR) for development
if (import.meta.hot) {
  import.meta.hot.accept()
}
