import type {
  MapSighting,
  ReportMap,
  ReportMapContact,
  ReportMapSite,
} from '#app/port/repository/map-knowledge'
import type { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import type { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import type { VisionSource } from '#core/world/fog/constant'
import type { MapKnowledge } from '#core/world/fog/knowledge'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WreckageSource } from '#core/wreckage/type'
import type { Resource } from '#shared/resource'

export type RevealSource =
  | 'signup'
  | 'settle'
  | 'capture'
  | 'outpost'
  | 'detection'
  | 'explore'
  | 'spy'
  | 'incoming'
  | 'battle'
  | 'expedition'
  | 'relic'
  | 'guild'

/** What a reveal found (slice 064 §4), for the report. */
export interface RevealResult {
  /** Cells newly Cartographié. */
  newly: number
  sites_found: ReportMapSite[]
  contacts: ReportMapContact[]
}

/**
 * What a viewer knows (slice 064 §8): the union of their map and their current alliance members', the En vue cells
 * of every member's vision source, and the sightings. `knowledge` / `vision` are `null` when everything is known and
 * in view (system players, specs that do not test the fog).
 */
export interface ViewerKnowledge {
  player_id: string
  /** The viewer and their current alliance members. */
  member_ids: string[]
  knowledge: MapKnowledge | null
  vision: MapKnowledge | null
  vision_sources: VisionSource[]
  /** Changes with any member's `player_map.revision` and with the membership (terrain ETag). */
  revision_key: string
  /** The viewer's own count (`player_map.mapped_count`). */
  mapped_count: number
  /** Effective Détection of the viewer (Ombre-only stacks and missions, slice 056). */
  detection_level: number
  /** Union of the members' sightings, the latest per cell and kind. */
  sightings(bounds?: { min_x: number, max_x: number, min_y: number, max_y: number }): Promise<MapSighting[]>
}

export const isKnownTo = (viewer: Pick<ViewerKnowledge, 'knowledge'>, coordinates: Coordinates): boolean =>
  viewer.knowledge === null || viewer.knowledge.has(coordinates)

export const isInViewOf = (viewer: Pick<ViewerKnowledge, 'knowledge' | 'vision'>, coordinates: Coordinates): boolean =>
  viewer.vision === null || (viewer.vision.has(coordinates) && isKnownTo(viewer, coordinates))

/**
 * What earlier slices ask the fog of slice 064 (reveals, knowledge gate, field posts and settlement hooks). Tests
 * bind a neutral adapter: everything known and in view, no post, reveals only write wreckage knowledge.
 */
export interface FogPort {
  viewer(player_id: string): Promise<ViewerKnowledge>
  /** Cheap key of what the viewer knows (members' revisions and membership): the terrain ETag. */
  knowledgeKey(player_id: string): Promise<string>
  /** The union of the members' maps alone (no vision); `null` when everything is known. */
  knownCells(player_id: string): Promise<MapKnowledge | null>
  /** Makes the cells Cartographié for the player, in the caller's transaction (`revealCells`). */
  reveal(args: {
    player_id: string
    cells: Coordinates[]
    at: number
    source: RevealSource
    /** Also reveal the wreckage of these cells (slice 048). */
    wreckage?: WreckageSource | null
    /** The cells' ids when the caller already has them (spares the neutral adapter a lookup). */
    cell_ids?: string[]
  }): Promise<RevealResult>
  /** Signup: the start disc and the nearest tier-1 site, silently. */
  onSignup(args: { player_id: string, city: Coordinates, system_controlled: boolean, at: number }): Promise<void>
  /** A city or outpost appeared, changed hands or disappeared on the cell (sightings, vision, discs). */
  onSettlementChanged(args: {
    coordinates: Coordinates
    at: number
    /** The new owner of a city or outpost (founded, created or captured): maps its disc. */
    gained?: { player_id: string, kind: 'city' | 'outpost' } | null
    /** The former owner (captured, abandoned, destroyed): snapshot of what their vision showed. */
    lost?: { player_id: string, kind: 'city' | 'outpost' } | null
  }): Promise<void>
  /** Détection reached a new level: outposts' widened ring when it is 4. */
  onDetectionResearched(args: { player_id: string, level: number, at: number }): Promise<void>
  /** An attack was created against a human player: the origin cell from effective Détection 2. */
  onIncomingAttack(args: { defender_player_id: string, origin: Coordinates, concealed: boolean, target_city_id: string | null, at: number }): Promise<void>
  /** After a battle (outcomes written). */
  onBattleFinished(args: {
    attacker_player_id: string
    defender_player_id: string
    origin: Coordinates
    destination: Coordinates
    destination_cell_id: string
    target_kind: BattleTargetKind
    /** A city or permanent outpost changed hands. */
    captured: 'city' | 'outpost' | null
    /** The defender's temporary outpost was destroyed. */
    destroyed_outpost: boolean
    at: number
  }): Promise<void>
  onAllianceJoined(args: { player_ids: string[] }): void
  /** Before the membership ends: the departing members keep the alliance's knowledge. */
  onAllianceDeparture(args: { departed_ids: string[], member_ids: string[], at: number }): Promise<void>
  /** Effective knowledge test (own ∪ alliance); system players know everything. */
  knows(args: { player_id: string, coordinates: Coordinates }): Promise<boolean>
  /** The player's post on that cell, if any. */
  postAt(args: { player_id: string, coordinates: Coordinates }): Promise<FieldPost | null>
  countPosts(player_id: string): Promise<number>
  /**
   * An explore party (or an expedition's survivors) stays in reconnaissance when it may (slice 064 §5): troops
   * merged on the cell, movement deleted, post created or extended. `null` when it goes home.
   */
  stay(args: { movement: MovementEntity, troops: TroopEntity[], cargo: Resource, at: number }): Promise<FieldPost | null>
  /**
   * Where the return trip of a movement goes: its origin, or the nearest own settlement when the origin is a field
   * cell (a hop); `null` when the player has no settlement left.
   */
  returnHome(args: { movement: MovementEntity }): Promise<Coordinates | null>
  /**
   * A temporary outpost was just created on the cell: other players' posts there go home, the owner's own post joins
   * the garrison; then the disc and sightings as for any new settlement.
   */
  onOutpostCreated(args: { player_id: string, cell_id: string, coordinates: Coordinates, at: number }): Promise<void>
  /** A field stack the sender may not see (Ombre-only, sender below Détection 5): treated as absent. */
  hidesStack(args: { viewer_id: string, troops: TroopEntity[] }): Promise<boolean>
  saveReportMap(args: { report_id: string, map: ReportMap }): Promise<void>
}
