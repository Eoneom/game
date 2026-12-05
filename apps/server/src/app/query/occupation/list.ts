import { Factory } from '#adapter/factory'
import type { OccupationView } from '#core/occupation/view'

/**
 * `GET /occupation` (slice 070 §10): the viewer's occupations as occupier and as owner, through the occupation port
 * (slice 073: the handler no longer reads the port).
 */
export function listOccupationViews({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<OccupationView[]> {
  return Factory.getOccupationPort().viewsFor({
    player_id,
    at,
  })
}
