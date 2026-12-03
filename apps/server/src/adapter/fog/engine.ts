import { Factory } from '#adapter/factory'
import type {
  FogPort,
  RevealResult,
  RevealSource,
  ViewerKnowledge,
} from '#app/port/fog'
import type { ReportMap } from '#app/port/repository/map-knowledge'
import { revealCells } from '#app/command/map/reveal'
import {
  refreshSightingsAt,
  snapshotVision,
} from '#app/command/map/sightings'
import { copyAllianceKnowledge } from '#app/command/map/alliance'
import { stayInReconnaissance } from '#app/command/troop/post/stay'
import { depositCargo } from '#app/command/troop/post/merge'
import {
  closePost,
  nearestHome,
  sendPostHome,
} from '#app/command/troop/post/shared'
import {
  effectiveDetection,
  listKnowledgeMembers,
  loadKnowledgeKey,
  loadViewerKnowledge,
} from '#app/query/world/knowledge'
import { AppService } from '#app/service'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { AppEvent } from '#core/events'
import { SHADE_DETECTION_LEVEL } from '#core/guild/constant/rules'
import { DETECTION_LEVEL_ATTACKER } from '#core/intel/service'
import { RelicModifiers } from '#core/relic/modifiers'
import { SiteService } from '#core/site/service'
import { TechnologyCode } from '#core/technology/constant/code'
import type { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'
import { TroopService } from '#core/troop/service'
import { MapKnowledge } from '#core/world/fog/knowledge'
import {
  CITY_MAPPED_RADIUS,
  outpostMappedRadius,
  settlementVisionRadius,
  SETTLEMENT_VISION_DETECTION_LEVEL,
  SIGNUP_SITE_MAX_DISTANCE,
  START_MAPPED_RADIUS,
} from '#core/world/fog/constant'
import { discCells } from '#core/world/fog/vision'
import type { Coordinates } from '#core/world/value/coordinates'
import type { WreckageSource } from '#core/wreckage/type'
import type { Resource } from '#shared/resource'

const manhattan = (left: Coordinates, right: Coordinates): number => Math.abs(left.x - right.x) + Math.abs(left.y - right.y)

/** The fog of slice 064 behind the port. */
export class EngineFogPort implements FogPort {
  viewer(player_id: string): Promise<ViewerKnowledge> {
    return loadViewerKnowledge(player_id)
  }

  reveal(args: {
    player_id: string
    cells: Coordinates[]
    at: number
    source: RevealSource
    wreckage?: WreckageSource | null
    cell_ids?: string[]
  }): Promise<RevealResult> {
    return revealCells(args)
  }

  async onSignup({
    player_id,
    city,
    system_controlled,
    at,
  }: { player_id: string, city: Coordinates, system_controlled: boolean, at: number }): Promise<void> {
    const cells = discCells(city, START_MAPPED_RADIUS)
    if (!system_controlled) {
      // The nearest active tier-1 public site within 15 cells, so « Explorer un site » stays reachable.
      const sites = (await Factory.getRepository().site.listActivePublic({ at }))
        .filter(site => site.tier === 1 && SiteService.isActive(site, at)
          && manhattan(site.coordinates, city) <= SIGNUP_SITE_MAX_DISTANCE)
        .sort((left, right) => manhattan(left.coordinates, city) - manhattan(right.coordinates, city))
      if (sites[0]) {
        cells.push(sites[0].coordinates)
      }
    }
    await revealCells({
      player_id,
      cells,
      at,
      source: 'signup',
    })
  }

  async onSettlementChanged({
    coordinates,
    at,
    gained,
    lost,
  }: {
    coordinates: Coordinates
    at: number
    gained?: { player_id: string, kind: 'city' | 'outpost' } | null
    lost?: { player_id: string, kind: 'city' | 'outpost' } | null
  }): Promise<void> {
    const repository = Factory.getRepository()
    if (gained) {
      const detection = gained.kind === 'outpost'
        ? await repository.technology.getLevel({
          player_id: gained.player_id,
          code: TechnologyCode.DETECTION,
        })
        : 0
      await revealCells({
        player_id: gained.player_id,
        cells: discCells(coordinates, gained.kind === 'city' ? CITY_MAPPED_RADIUS : outpostMappedRadius(detection)),
        at,
        source: gained.kind === 'city' ? 'settle' : 'outpost',
      })
    }
    if (lost && lost.player_id !== gained?.player_id) {
      const detection = await repository.technology.getLevel({
        player_id: lost.player_id,
        code: TechnologyCode.DETECTION,
      })
      await snapshotVision({
        player_id: lost.player_id,
        center: coordinates,
        radius: settlementVisionRadius(lost.kind, detection),
        at,
      })
    }
    await refreshSightingsAt({
      coordinates,
      at,
    })
    const owners = [
      gained?.player_id,
      lost?.player_id,
    ].filter((player_id): player_id is string => Boolean(player_id))
    const player_ids = new Set<string>()
    for (const owner of new Set(owners)) {
      for (const member of await listKnowledgeMembers(owner)) {
        player_ids.add(member)
      }
    }
    if (player_ids.size > 0) {
      Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldVisionChanged, { player_ids: [ ...player_ids ] }))
    }
  }

  async onDetectionResearched({
    player_id,
    level,
    at,
  }: { player_id: string, level: number, at: number }): Promise<void> {
    if (level !== SETTLEMENT_VISION_DETECTION_LEVEL) {
      return
    }
    const repository = Factory.getRepository()
    const outposts = await repository.outpost.list({ player_id })
    const cells: Coordinates[] = []
    for (const outpost of outposts) {
      const cell = await repository.cell.getById(outpost.cell_id)
      cells.push(...discCells(cell.coordinates, outpostMappedRadius(level)))
    }
    if (cells.length > 0) {
      await revealCells({
        player_id,
        cells,
        at,
        source: 'detection',
      })
    }
    const player_ids = await listKnowledgeMembers(player_id)
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldVisionChanged, { player_ids }))
  }

  async onIncomingAttack({
    defender_player_id,
    origin,
    concealed,
    target_city_id,
    at,
  }: { defender_player_id: string, origin: Coordinates, concealed: boolean, target_city_id: string | null, at: number }): Promise<void> {
    if (concealed || Factory.getWorldEventService().isMisted(origin, at)) {
      return
    }
    const defender = await Factory.getRepository().player.get(defender_player_id)
    if (defender.system_controlled) {
      return
    }
    const levels = await AppService.getTechnologyLevels({
      player_id: defender_player_id,
      codes: [ TechnologyCode.DETECTION ],
    })
    const bonus = target_city_id
      ? RelicModifiers.detectionBonus(await AppService.getRelicEffects({ player_id: defender_player_id }), target_city_id)
      : 0
    if (levels[TechnologyCode.DETECTION] + bonus < DETECTION_LEVEL_ATTACKER) {
      return
    }
    await revealCells({
      player_id: defender_player_id,
      cells: [ origin ],
      at,
      source: 'incoming',
    })
  }

  async onBattleFinished({
    attacker_player_id,
    defender_player_id,
    origin,
    destination,
    destination_cell_id,
    target_kind,
    captured,
    destroyed_outpost,
    at,
  }: {
    attacker_player_id: string
    defender_player_id: string
    origin: Coordinates
    destination: Coordinates
    destination_cell_id: string
    target_kind: BattleTargetKind
    captured: 'city' | 'outpost' | null
    destroyed_outpost: boolean
    at: number
  }): Promise<void> {
    const repository = Factory.getRepository()
    const defender = await repository.player.get(defender_player_id)
    if (!defender.system_controlled) {
      const map = await repository.map_knowledge.get(defender_player_id)
      if (!map.knowledge.has(origin)) {
        await revealCells({
          player_id: defender_player_id,
          cells: [ origin ],
          at,
          source: 'battle',
        })
      }
    }
    if (captured) {
      await this.onSettlementChanged({
        coordinates: destination,
        at,
        gained: {
          player_id: attacker_player_id,
          kind: captured,
        },
        lost: {
          player_id: defender_player_id,
          kind: captured,
        },
      })
    } else if (destroyed_outpost) {
      await this.onSettlementChanged({
        coordinates: destination,
        at,
        lost: {
          player_id: defender_player_id,
          kind: 'outpost',
        },
      })
    }
    if (target_kind === BattleTargetKind.FIELD) {
      const posts = await repository.field_post.listOnCell(destination_cell_id)
      for (const post of posts) {
        const troops = await repository.troop.listInCell({
          cell_id: post.cell_id,
          player_id: post.player_id,
        })
        if (!troops.some(troop => troop.count > 0)) {
          await closePost({
            post,
            event: 'lost',
            at,
          })
        }
      }
    }
  }

  onAllianceJoined({ player_ids }: { player_ids: string[] }): void {
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldKnowledgeChanged, { player_ids }))
  }

  onAllianceDeparture(args: { departed_ids: string[], member_ids: string[], at: number }): Promise<void> {
    return copyAllianceKnowledge(args)
  }

  async knowledgeKey(player_id: string): Promise<string> {
    return (await loadKnowledgeKey(player_id)).key
  }

  async knownCells(player_id: string): Promise<MapKnowledge | null> {
    const {
      member_ids,
      system,
    } = await loadKnowledgeKey(player_id)
    if (system) {
      return null
    }
    const maps = await Factory.getRepository().map_knowledge.getMany(member_ids)
    return maps.reduce((union, map) => union.union(map.knowledge), MapKnowledge.empty())
  }

  async knows({
    player_id,
    coordinates,
  }: { player_id: string, coordinates: Coordinates }): Promise<boolean> {
    const repository = Factory.getRepository()
    const player = await repository.player.get(player_id)
    if (player.system_controlled) {
      return true
    }
    const member_ids = await listKnowledgeMembers(player_id)
    const maps = await repository.map_knowledge.getMany(member_ids)
    return maps.some(map => map.knowledge.has(coordinates))
  }

  async postAt({
    player_id,
    coordinates,
  }: { player_id: string, coordinates: Coordinates }): Promise<FieldPost | null> {
    const repository = Factory.getRepository()
    const cell = await repository.cell.getCell({ coordinates })
    return repository.field_post.findOnCell({
      player_id,
      cell_id: cell.id,
    })
  }

  countPosts(player_id: string): Promise<number> {
    return Factory.getRepository().field_post.countByPlayer(player_id)
  }

  stay(args: { movement: MovementEntity, troops: TroopEntity[], cargo: Resource, at: number }): Promise<FieldPost | null> {
    return stayInReconnaissance(args)
  }

  async returnHome({ movement }: { movement: MovementEntity }): Promise<Coordinates | null> {
    const repository = Factory.getRepository()
    const origin_cell = await repository.cell.getCell({ coordinates: movement.origin })
    const [
      city,
      outpost,
    ] = await Promise.all([
      repository.city.searchByCell({ cell_id: origin_cell.id }),
      repository.outpost.searchByCell({ cell_id: origin_cell.id }),
    ])
    if (city?.isOwnedBy(movement.player_id) || outpost?.isOwnedBy(movement.player_id)) {
      return movement.origin
    }
    // A hop's origin is a field cell: a `base` arriving there would found a camp (slice 064 §5).
    return nearestHome({
      player_id: movement.player_id,
      from: movement.destination,
    })
  }

  async onOutpostCreated({
    player_id,
    cell_id,
    coordinates,
    at,
  }: { player_id: string, cell_id: string, coordinates: Coordinates, at: number }): Promise<void> {
    const repository = Factory.getRepository()
    for (const post of await repository.field_post.listOnCell(cell_id)) {
      if (post.player_id === player_id) {
        // The scouts join the new camp's garrison: one row per unit code.
        const troops = await repository.troop.listInCell({
          cell_id,
          player_id,
        })
        const merged = TroopService.mergeTroopsInCell({
          movement_troops: troops,
          destination_troops: [],
          cell_id,
        })
        const kept = new Set(merged.map(troop => troop.id))
        await Promise.all([
          ...merged.map(troop => repository.troop.updateOne(troop)),
          ...troops.filter(troop => !kept.has(troop.id)).map(troop => repository.troop.delete(troop.id)),
        ])
        // Slice 068 §4.2: the post's cargo joins the camp's stock (what it cannot take is wreckage, water lost).
        await depositCargo({
          player_id,
          cell_id,
          city_id: null,
          cargo: post.cargo,
          at,
        })
        await closePost({
          post,
          event: 'returned',
          at,
        })
      } else {
        await sendPostHome({
          post,
          event: 'returned',
          at,
        })
      }
    }
    await this.onSettlementChanged({
      coordinates,
      at,
      gained: {
        player_id,
        kind: 'outpost',
      },
    })
  }

  async hidesStack({
    viewer_id,
    troops,
  }: { viewer_id: string, troops: TroopEntity[] }): Promise<boolean> {
    if (!FieldPostService.isShadeOnly(troops)) {
      return false
    }
    return await effectiveDetection(viewer_id) < SHADE_DETECTION_LEVEL
  }

  saveReportMap(args: { report_id: string, map: ReportMap }): Promise<void> {
    return Factory.getRepository().map_knowledge.saveReportMap(args)
  }
}
