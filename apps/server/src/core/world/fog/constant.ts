/**
 * Fog and reconnaissance (slice 064 §2): every vision and reveal radius in one place, read by both sides.
 * Relative imports only: re-exported by the API client. Distances are Manhattan (a disc of radius r holds
 * 2r² + 2r + 1 cells).
 */

/** Disc mapped around the first city at signup. */
export const START_MAPPED_RADIUS = 4
/** Disc mapped when a city is founded or captured. */
export const CITY_MAPPED_RADIUS = 4
/** Disc mapped when an outpost (temporary or permanent) is created or captured. */
const OUTPOST_MAPPED_RADIUS = 2
/** En vue around each city. */
export const CITY_VISION_RADIUS = 3
/** En vue around each outpost; never above `OUTPOST_MAPPED_RADIUS` (a vision disc is always Cartographié). */
export const OUTPOST_VISION_RADIUS = 2
/** En vue around each reconnaissance (a field post holding a scout). */
export const RECONNAISSANCE_VISION_RADIUS = 1
/** Détection level that widens city and outpost vision, and by how much. */
export const SETTLEMENT_VISION_DETECTION_LEVEL = 4
export const SETTLEMENT_VISION_DETECTION_BONUS = 1
/** Disc mapped around the destination of an explore holding a scout. */
const SCOUT_REVEAL_RADIUS = 1
/** Each Espionnage level reached adds 1 to the scout reveal radius (radius 3 at Espionnage 6). */
const SCOUT_REVEAL_ESPIONAGE_LEVELS: readonly number[] = [
  3,
  6,
]
/** A plain explore rolls a trouvaille only when it mapped at least this many new cells. */
export const TROUVAILLE_MIN_NEW_CELLS = 3
/** How early a foreign movement's visible stretch is sent by `GET /world/sightings` (not scaled). */
export const SIGHTING_LOOKAHEAD_MS = 60_000
/** Web refetch period of `GET /world/sightings` while the map is open. */
export const SIGHTINGS_POLL_MS = 30_000
/** Signup also maps the nearest active tier-1 public site within this many cells of the first city. */
export const SIGNUP_SITE_MAX_DISTANCE = 15
/** Terrain index sent by `GET /world/terrain` for an Inconnu cell. */
export const UNKNOWN_TERRAIN_INDEX = 255

/** Inconnu (never seen), Cartographié (seen once), En vue (inside the current vision). */
export type CellState = 'unknown' | 'mapped' | 'in_view'

export type VisionSourceKind = 'city' | 'outpost' | 'reconnaissance' | 'occupation'

/** Vision radius of an occupation garrison around the place it holds (slice 070 §3.4). */
export const OCCUPATION_VISION_RADIUS = 1

/** A disc of En vue cells around a city, an outpost, a reconnaissance or an occupation of the viewer or an ally. */
export interface VisionSource {
  kind: VisionSourceKind
  x: number
  y: number
  radius: number
  owner_player_id: string
}

/** City or outpost vision with the Détection bonus. */
export const settlementVisionRadius = (kind: 'city' | 'outpost', detection_level: number): number =>
  (kind === 'city' ? CITY_VISION_RADIUS : OUTPOST_VISION_RADIUS)
  + (detection_level >= SETTLEMENT_VISION_DETECTION_LEVEL ? SETTLEMENT_VISION_DETECTION_BONUS : 0)

/** Disc mapped around a new or captured outpost: its vision disc when Détection widens it. */
export const outpostMappedRadius = (detection_level: number): number =>
  Math.max(OUTPOST_MAPPED_RADIUS, settlementVisionRadius('outpost', detection_level))

/** Radius mapped around an explore's destination: 0 without a scout, else 1 plus 1 per Espionnage level reached. */
export const scoutRevealRadius = ({
  has_scout,
  espionage_level,
}: { has_scout: boolean, espionage_level: number }): number => has_scout
  ? SCOUT_REVEAL_RADIUS + SCOUT_REVEAL_ESPIONAGE_LEVELS.filter(level => espionage_level >= level).length
  : 0

export const cellState = ({
  known,
  in_view,
}: { known: boolean, in_view: boolean }): CellState => {
  if (!known) {
    return 'unknown'
  }
  return in_view ? 'in_view' : 'mapped'
}
