/**
 * Features later slices bring (slice 052). Guide steps that need an unshipped feature are skipped automatically and
 * tasks that need one are never drawn. Each slice flips its flag when it lands.
 */
export type ObjectiveFeature = 'wreckage' | 'exploration_sites' | 'relics'

const SHIPPED_OBJECTIVE_FEATURES: Record<ObjectiveFeature, boolean> = {
  /** Slice 048 battle wreckage (« Récupérer »). */
  wreckage: true,
  /** Slice 049 exploration sites, site events and the Journal. */
  exploration_sites: true,
  /** Slice 050 relics (`relics_obtained`, `relic_powers_used`, `story:holds_relic:*`). */
  relics: true,
}

export const isFeatureShipped = (feature: ObjectiveFeature | undefined): boolean => feature === undefined || SHIPPED_OBJECTIVE_FEATURES[feature]
