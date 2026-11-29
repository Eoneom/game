/** Relative imports only: shared with the API client (slice 061). */
export enum RouteError {
  NOT_FOUND = 'route:not-found',
  INVALID_NAME = 'route:invalid-name',
  INVALID_ORIGIN = 'route:invalid-origin',
  INVALID_DESTINATION = 'route:invalid-destination',
  NOT_ALLY = 'route:not-ally',
  INVALID_CARGO = 'route:invalid-cargo',
  CAPACITY_EXCEEDED = 'route:capacity-exceeded',
  WATER_TO_OUTPOST = 'route:water-to-outpost',
  CARRIERS_UNAVAILABLE = 'route:carriers-unavailable',
  INVALID_RULE = 'route:invalid-rule',
  REFUSED = 'route:refused',
  INVALID_REFUSALS = 'route:invalid-refusals',
}
