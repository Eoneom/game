/** Occupation errors (slice 070). Relative imports only: re-exported by the API client. */
export enum OccupationError {
  /** « Occuper » toward a place in its répit. */
  IMMUNE = 'occupation:immune',
  NOT_OCCUPIER = 'occupation:not-occupier',
  NOT_OWNER = 'occupation:not-owner',
  REVOLT_COOLDOWN = 'occupation:revolt-cooldown',
  /** The owner's combat units in an occupied place cannot leave it. */
  UNITS_CONFINED = 'occupation:units-confined',
  /** No new defense in an occupied city. */
  DEFENSES_BLOCKED = 'occupation:defenses-blocked',
  NOT_FOUND = 'occupation:not-found',
  /** « Rapatrier le tribut » without a carrier of the garrison, or toward a place that is not the occupier's. */
  INVALID_HAUL = 'occupation:invalid-haul',
  /** No resource route may leave an occupied place (v1). */
  ROUTE_BLOCKED = 'occupation:route-blocked',
}
