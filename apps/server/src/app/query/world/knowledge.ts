import { createHash } from 'crypto'
import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import type { ViewerKnowledge } from '#app/port/fog'
import type { MapSighting } from '#app/port/repository/map-knowledge'
import { WorldCellCache } from '#app/query/world/world-cells'
import { RelicModifiers } from '#core/relic/modifiers'
import { TechnologyCode } from '#core/technology/constant/code'
import {
  OCCUPATION_VISION_RADIUS,
  settlementVisionRadius,
  type VisionSource,
} from '#core/world/fog/constant'
import { FieldPostService } from '#core/troop/post/service'
import { MapKnowledge } from '#core/world/fog/knowledge'
import { VisionService } from '#core/world/fog/vision'

/** The viewer and their current alliance members (slice 064 §8). */
export async function listKnowledgeMembers(player_id: string): Promise<string[]> {
  const repository = Factory.getRepository()
  const membership = await repository.alliance.findMembership(player_id)
  if (!membership) {
    return [ player_id ]
  }
  const members = await repository.alliance.listMembers(membership.alliance_id)
  return [
    player_id,
    ...members.map(member => member.player_id).filter(id => id !== player_id),
  ]
}

const hashKey = (parts: string[]): string => createHash('sha1').update(parts.join('|')).digest('base64url').slice(0, 16)

/** Changes with any member's revision and with the membership: the terrain ETag (slice 064 §6). */
export async function loadKnowledgeKey(player_id: string): Promise<{ key: string, member_ids: string[], system: boolean }> {
  const repository = Factory.getRepository()
  const player = await repository.player.get(player_id)
  if (player.system_controlled) {
    return {
      key: 'all',
      member_ids: [ player_id ],
      system: true,
    }
  }
  const member_ids = await listKnowledgeMembers(player_id)
  const revisions = await repository.map_knowledge.listRevisions(member_ids)
  return {
    key: hashKey([ ...member_ids ].sort().map(id => `${id}:${revisions.get(id) ?? 0}`)),
    member_ids,
    system: false,
  }
}

/** Effective Détection: the technology plus the strongest relic bonus (slice 050). */
export async function effectiveDetection(player_id: string): Promise<number> {
  const [
    levels,
    effects,
  ] = await Promise.all([
    AppService.getTechnologyLevels({
      player_id,
      codes: [ TechnologyCode.DETECTION ],
    }),
    AppService.getRelicEffects({ player_id }),
  ])
  return levels[TechnologyCode.DETECTION] + RelicModifiers.maxDetectionBonus(effects)
}

/** Every vision source of these players, each settlement with its owner's Détection (slice 064 §2). */
async function listVisionSources(player_ids: string[]): Promise<VisionSource[]> {
  const repository = Factory.getRepository()
  const world = await WorldCellCache.get(repository)
  const per_player = await Promise.all(player_ids.map(async (player_id) => {
    const [
      cities,
      outposts,
      detection,
    ] = await Promise.all([
      repository.city.list({ player_id }),
      repository.outpost.list({ player_id }),
      repository.technology.getLevel({
        player_id,
        code: TechnologyCode.DETECTION,
      }),
    ])
    const sources: VisionSource[] = []
    for (const [
      kind,
      cell_id,
    ] of [
        ...cities.map(city => [
          'city',
          city.cell_id,
        ] as const),
        ...outposts.map(outpost => [
          'outpost',
          outpost.cell_id,
        ] as const),
      ]) {
      const cell = world.by_id.get(cell_id)
      if (cell) {
        sources.push({
          kind,
          x: cell.coordinates.x,
          y: cell.coordinates.y,
          radius: settlementVisionRadius(kind, detection),
          owner_player_id: player_id,
        })
      }
    }
    return sources
  }))
  // Slice 068: every post is a vision source, radius 1 with a scout-role unit, else its own cell.
  const posts = await repository.field_post.listByPlayers(player_ids)
  const post_sources = await Promise.all(posts.map(async (post): Promise<VisionSource> => {
    const troops = await repository.troop.listInCell({
      cell_id: post.cell_id,
      player_id: post.player_id,
    })
    return {
      kind: 'reconnaissance',
      x: post.coordinates.x,
      y: post.coordinates.y,
      radius: FieldPostService.visionRadius(troops.filter(troop => troop.movement_id === null)),
      owner_player_id: post.player_id,
    }
  }))
  // Slice 070 §3.4: an occupation garrison sees radius 1 around the place it holds.
  const occupation_sources = (await Factory.getOccupationPort().openByOccupiers(player_ids)).map((occupation): VisionSource => ({
    kind: 'occupation',
    x: occupation.coordinates.x,
    y: occupation.coordinates.y,
    radius: OCCUPATION_VISION_RADIUS,
    owner_player_id: occupation.occupier_player_id,
  }))
  return [
    ...per_player.flat(),
    ...post_sources,
    ...occupation_sources,
  ]
}

/** Union of sightings keeping the latest per cell and kind. */
const latestSightings = (rows: MapSighting[]): MapSighting[] => {
  const by_key = new Map<string, MapSighting>()
  for (const row of rows) {
    const key = `${row.coordinates.x}:${row.coordinates.y}:${row.kind}`
    const known = by_key.get(key)
    if (!known || known.seen_at < row.seen_at) {
      by_key.set(key, row)
    }
  }
  return [ ...by_key.values() ]
}

/**
 * What a viewer knows (slice 064 §8), read once per request: the union of the members' bitmaps (one 20 KB row
 * each), every member's vision source and the viewer's effective Détection. System players know everything.
 */
export async function loadViewerKnowledge(player_id: string): Promise<ViewerKnowledge> {
  const repository = Factory.getRepository()
  const {
    key,
    member_ids,
    system,
  } = await loadKnowledgeKey(player_id)
  if (system) {
    return {
      player_id,
      member_ids,
      knowledge: null,
      vision: null,
      vision_sources: [],
      revision_key: key,
      mapped_count: 0,
      detection_level: await effectiveDetection(player_id),
      sightings: async () => [],
    }
  }
  const [
    maps,
    vision_sources,
    detection_level,
  ] = await Promise.all([
    repository.map_knowledge.getMany(member_ids),
    listVisionSources(member_ids),
    effectiveDetection(player_id),
  ])
  const knowledge = maps.reduce((union, map) => union.union(map.knowledge), MapKnowledge.empty())
  return {
    player_id,
    member_ids,
    knowledge,
    vision: VisionService.cells(vision_sources),
    vision_sources,
    revision_key: key,
    mapped_count: maps.find(map => map.player_id === player_id)?.mapped_count ?? 0,
    detection_level,
    sightings: async bounds => latestSightings(await repository.map_knowledge.listSightings({
      player_ids: member_ids,
      bounds,
    })),
  }
}
