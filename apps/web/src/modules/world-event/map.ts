import type { WorldEventView } from '@eoneom/api-client'

import { effectLines, formatCountdown, worldEventName } from '#world-event/translations'

/** Hover line of an event on the map (slice 053): name, first effect, time left. */
export const worldEventHoverLine = (event: WorldEventView, now: number): string => {
  const when = event.status === 'announced'
    ? `dans ${formatCountdown(event.starts_at - now)}`
    : `encore ${formatCountdown(event.ends_at - now)}`
  const effect = effectLines(event)[0]
  return [ worldEventName(event), effect, when ].filter(Boolean).join(' — ')
}
