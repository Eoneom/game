import { createFileRoute } from '@tanstack/react-router'

import { parseSeedSearch, type SeedSearch } from '#world-event/seed-search'

/**
 * World events (slice 053). Slice 076: `?seed=<world_event_id>` opens the seeding dialog of a storm or a mist,
 * `&target_kind=city|outpost&target_id=` prefills the place to protect.
 */
export const Route = createFileRoute('/events')({
  validateSearch: (search: Record<string, unknown>): SeedSearch => parseSeedSearch(search),
})
