import { Factory } from '#adapter/factory'
import { movementPolyline } from '#core/world/path/encoding'
import { AppService } from '#app/service'
import { resolveMovementArriveAt } from '#app/query/troop/movement/resolve-arrive-at'
import { stacksToBattleStacks } from '#app/command/troop/movement/attack-target'
import { GenericQuery } from '#query/generic'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import {
  DETECTION_LEVEL_ALERT,
  IntelService,
} from '#core/intel/service'
import {
  IncomingAttack,
  IncomingAttackView,
} from '#core/intel/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { RelicModifiers } from '#core/relic/modifiers'
import { Coordinates } from '#core/world/value/coordinates'
import type { WorldEventRecord } from '#core/world-event/type'
import { waveCount } from '#core/world-event/horde'
import { gameTimeScale } from '#shared/game-time-scale'
import { loadMovementTimeline } from '#app/command/troop/movement/timeline'
import { findMovementInFlight } from '#app/command/troop/movement/intercept'
import type { FieldPost } from '#core/troop/post/entity'

/** The wave of a horde movement: the spawned wave whose arrival window holds the movement's arrival. */
const hordeWave = (hordes: WorldEventRecord[], world_event_id: string | null, arrive_at: number): { wave: number, wave_count: number } | null => {
  const event = world_event_id ? hordes.find(candidate => candidate.id === world_event_id) : undefined
  if (!event) {
    return null
  }
  const waves = event.state.waves ?? []
  const entry = waves.find(candidate => candidate.arrive_from <= arrive_at && arrive_at <= candidate.arrive_to) ?? waves[waves.length - 1]
  return entry
    ? {
      wave: entry.wave,
      wave_count: waveCount(event.ends_at - event.starts_at, gameTimeScale),
    }
    : null
}

interface TroopMovementIncomingQueryRequest {
  player_id: string
}

interface TroopMovementIncomingQueryResponse {
  movements: IncomingAttackView[]
}

/**
 * Incoming attacks visible to the player (slice 030), filtered by their `detection` level read on each call.
 * Arrived attacks (no pending finish job) are hidden, as in the movement list; spy movements are never listed.
 */
export class TroopMovementIncomingQuery extends GenericQuery<TroopMovementIncomingQueryRequest, TroopMovementIncomingQueryResponse> {
  constructor() {
    super({ name: 'troop:movement:incoming' })
  }

  protected async get({ player_id }: TroopMovementIncomingQueryRequest): Promise<TroopMovementIncomingQueryResponse> {
    const levels = await AppService.getTechnologyLevels({
      player_id,
      codes: [ TechnologyCode.DETECTION ]
    })
    const detection_level = levels[TechnologyCode.DETECTION]
    // Relic detection bonus against attacks targeting the holding city (slice 050).
    const relic_effects = await AppService.getRelicEffects({ player_id })
    if (detection_level + RelicModifiers.maxDetectionBonus(relic_effects) < DETECTION_LEVEL_ALERT) {
      return { movements: [] }
    }

    const now_at = Date.now()
    // Attacks into the mist stay hidden until they arrive (slice 053), evaluated at read time.
    const world_events = Factory.getWorldEventService()
    const movements = (await this.repository.movement.listIncomingAttacks({ player_id }))
      .filter(movement => !world_events.isMisted(movement.destination, now_at))
    const hordes = movements.some(movement => movement.world_event_id)
      ? (await this.repository.world_event.listByStatuses([ 'active' ])).filter(event => event.code === 'ash_night')
      : []
    const job_queue = Factory.getJobQueue()

    const views = await Promise.all(movements.map(async (movement) => {
      const arrive_at = await resolveMovementArriveAt({
        movement_id: movement.id,
        job_queue,
      })
      if (arrive_at === null) {
        return null
      }

      const [
        troops,
        attacker,
        target,
      ] = await Promise.all([
        this.repository.troop.listByMovement({ movement_id: movement.id }),
        this.repository.player.get(movement.player_id),
        this.resolveTarget({
          player_id,
          coordinates: movement.destination,
        }),
      ])

      const target_level = detection_level + RelicModifiers.detectionBonus(
        relic_effects,
        target.kind === BattleTargetKind.CITY ? target.id : null
      )
      if (target_level < DETECTION_LEVEL_ALERT) {
        return null
      }
      return IntelService.toIncomingAttackView({
        detection_level: target_level,
        attack: {
          id: movement.id,
          target,
          arrive_at,
          origin: movement.origin,
          path: movementPolyline(movement),
          departure_at: movement.started_at,
          attacker: {
            name: attacker.name,
            faction_code: attacker.faction_code,
          },
          troops: stacksToBattleStacks(troops),
          world_event_id: movement.world_event_id,
          horde_wave: hordeWave(hordes, movement.world_event_id, arrive_at),
        },
      })
    }))

    const interceptions = await this.listInterceptions({
      player_id,
      detection_level,
      at: now_at,
    })

    return {
      movements: [
        ...views.filter((view): view is IncomingAttackView => view !== null).map(view => ({
          ...view,
          kind: 'attack' as const,
          target_movement_id: null,
        })),
        ...interceptions,
      ].sort((left, right) => left.arrive_at - right.arrive_at),
    }
  }

  /**
   * Interceptions aimed at the viewer's movements (slice 068 §6.1), travelling or waiting on their cell, with the same
   * Détection rules as an attack; the ETA is the meeting (when the target enters the cell).
   */
  private async listInterceptions({
    player_id,
    detection_level,
    at,
  }: {
    player_id: string
    detection_level: number
    at: number
  }): Promise<IncomingAttackView[]> {
    if (detection_level < DETECTION_LEVEL_ALERT) {
      return []
    }
    const world_events = Factory.getWorldEventService()
    const [
      movements,
      posts,
    ] = await Promise.all([
      this.repository.movement.listInterceptionsAimedAt({ player_id }),
      this.repository.field_post.listInterceptPostsAimedAt(player_id),
    ])
    const meetAt = async (target_movement_id: string, cell: Coordinates): Promise<number | null> => {
      const target = await findMovementInFlight(target_movement_id, at)
      if (!target) {
        return null
      }
      const timeline = await loadMovementTimeline(target)
      const index = timeline.indexAhead(cell, at)
      return index === null ? null : timeline.entryAt(index)
    }
    const view = async ({
      id,
      owner_id,
      target_movement_id,
      cell,
      origin,
      path,
      departure_at,
      troops,
      meet_at,
    }: {
      id: string
      owner_id: string
      target_movement_id: string
      cell: Coordinates
      origin: Coordinates
      path?: [number, number][]
      departure_at: number
      troops: IncomingAttack['troops']
      meet_at: number | null
    }): Promise<IncomingAttackView | null> => {
      if (meet_at === null || world_events.isMisted(cell, at)) {
        return null
      }
      const owner = await this.repository.player.get(owner_id)
      const base = IntelService.toIncomingAttackView({
          detection_level,
          attack: {
            id,
            target: {
              kind: BattleTargetKind.FIELD,
              id: null,
              name: null,
              coordinates: cell,
            },
            arrive_at: meet_at,
            origin,
            ...(path ? { path } : {}),
            departure_at,
            attacker: {
              name: owner.name,
              faction_code: owner.faction_code,
            },
            troops,
            world_event_id: null,
            horde_wave: null,
          },
        })
      return base
        ? {
          ...base,
          kind: 'interception',
          target_movement_id,
        }
        : null
    }
    const travelling = await Promise.all(movements.map(async (movement) => {
      if (!movement.target_movement_id) {
        return null
      }
      const troops = await this.repository.troop.listByMovement({ movement_id: movement.id })
      return view({
        id: movement.id,
        owner_id: movement.player_id,
        target_movement_id: movement.target_movement_id,
        cell: movement.destination,
        origin: movement.origin,
        path: movementPolyline(movement),
        departure_at: movement.started_at,
        troops: stacksToBattleStacks(troops),
        meet_at: await meetAt(movement.target_movement_id, movement.destination),
      })
    }))
    const waiting = await Promise.all(posts.map(async (post: FieldPost) => {
      if (!post.intercept_movement_id) {
        return null
      }
      const troops = (await this.repository.troop.listInCell({
        cell_id: post.cell_id,
        player_id: post.player_id,
      })).filter(troop => troop.movement_id === null && troop.count > 0)
      return view({
        id: post.id,
        owner_id: post.player_id,
        target_movement_id: post.intercept_movement_id,
        cell: post.coordinates,
        origin: post.coordinates,
        departure_at: post.arrived_at,
        troops: stacksToBattleStacks(troops),
        meet_at: post.intercept_meet_at ?? await meetAt(post.intercept_movement_id, post.coordinates),
      })
    }))
    return [
      ...travelling,
      ...waiting,
    ].filter((entry): entry is IncomingAttackView => entry !== null)
  }

  private async resolveTarget({
    player_id,
    coordinates,
  }: {
    player_id: string
    coordinates: Coordinates
  }): Promise<IncomingAttack['target']> {
    const cell = await this.repository.cell.getCell({ coordinates })

    const city = await this.repository.city.searchByCell({ cell_id: cell.id })
    if (city?.isOwnedBy(player_id)) {
      return {
        kind: BattleTargetKind.CITY,
        id: city.id,
        name: city.name,
        coordinates,
      }
    }

    const outpost = await this.repository.outpost.searchByCell({ cell_id: cell.id })
    if (outpost?.isOwnedBy(player_id)) {
      return {
        kind: BattleTargetKind.OUTPOST,
        id: outpost.id,
        name: null,
        coordinates,
      }
    }

    return {
      kind: BattleTargetKind.FIELD,
      id: null,
      name: null,
      coordinates,
    }
  }
}
