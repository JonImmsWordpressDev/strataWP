/**
 * Main Theme JavaScript
 *
 * Built with StrataWP
 */

// Import styles
import '../scss/main.scss'

/**
 * Smooth scroll for anchor links
 */
function initSmoothScroll(): void {
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const href = anchor.getAttribute('href')
      if (!href || href === '#') return

      const target = document.querySelector(href)
      if (target) {
        e.preventDefault()
        target.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        })
      }
    })
  })
}

/**
 * Initialize theme
 */
function init(): void {
  initSmoothScroll()

  console.log('⚒️ StrataWP theme loaded!')
}

// Run on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init)
} else {
  init()
}

// Hot Module Replacement (HMR) for development
if (import.meta.hot) {
  import.meta.hot.accept(() => {
    console.log('⚡ HMR: Reloading...')
  })
}
