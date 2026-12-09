/** `/events` search of slice 076: the seeding dialog of a storm or a mist, with the place to protect. */
export type SeedSearch = { seed?: string, target_kind?: 'city' | 'outpost', target_id?: string }

export const parseSeedSearch = (search: Record<string, unknown>): SeedSearch => {
  const seed = typeof search.seed === 'string' && search.seed ? search.seed : undefined
  const target_kind = search.target_kind === 'city' || search.target_kind === 'outpost' ? search.target_kind : undefined
  const target_id = typeof search.target_id === 'string' && search.target_id ? search.target_id : undefined
  return {
    seed,
    target_kind: seed && target_id ? target_kind : undefined,
    target_id: seed && target_kind ? target_id : undefined,
  }
}

/** The link to the seeding dialog of `world_event_id`, prefilled with a settlement. */
export const seedLink = (world_event_id: string, target?: { kind: 'city' | 'outpost', id: string }): { to: '/events', search: SeedSearch } => ({
  to: '/events',
  search: {
    seed: world_event_id,
    ...(target ? { target_kind: target.kind, target_id: target.id } : {}),
  },
})
