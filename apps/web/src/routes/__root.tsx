import { createRootRouteWithContext, retainSearchParams } from '@tanstack/react-router'

import App from '../App'
import { validateShellSearch } from '#ui/shell/search'

/**
 * The world is the layout of every player screen (slice 057): its view (`x`, `y`, `zoom`, `layers`, slice 044) is a
 * search param of every route and survives panel changes; `detail` does not (a new screen closes the detail panel).
 */
export const Route = createRootRouteWithContext()({
  validateSearch: validateShellSearch,
  search: {
    middlewares: [ retainSearchParams([ 'x', 'y', 'zoom', 'layers' ]) ],
  },
  component: App,
})
