import { store, getContext } from '@wordpress/interactivity'

interface TogglePanelContext {
  isOpen: boolean
}

store('strata-advanced/toggle-panel', {
  actions: {
    toggle() {
      const context = getContext<TogglePanelContext>()
      context.isOpen = !context.isOpen
    },
  },
})
