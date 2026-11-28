import { MapSearch, validateMapSearch } from '#map/search'
import { validateDetail } from '#ui/shell/detail'

type ShellSearch = MapSearch & {
  /** Detail panel selection `kind:id` (slice 057). */
  detail?: string
}

/** Root route `validateSearch` (slice 057): the world's view (044) and the detail panel, on every route. */
export const validateShellSearch = (search: Record<string, unknown>): ShellSearch => ({
  ...validateMapSearch(search),
  detail: validateDetail(search.detail),
})
