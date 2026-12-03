import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { notifyIncomingAttack } from '#app/command/troop/movement/create'
import {
  createWorldEventReport,
  worldEventScale,
} from '#app/command/world-event/shared'
import type { HumanSettlement } from '#app/port/repository/world-event'
import { resolveMovementArriveAt } from '#app/query/troop/movement/resolve-arrive-at'
import { AppEvent } from '#core/events'
import {
  coverWindow,
  type DriftingRegion,
  driftSpeedPerMs,
  regionAt,
  sweptCells,
} from '#core/world-event/drift'
import {
  driftingRegionOf,
  regionContains,
} from '#core/world-event/region'
import type { WorldEventRecord } from '#core/world-event/type'

/** `city:<id>` / `outpost:<id>`: the keys of `state_json.covered` (slice 071 §4). */
const settlementKey = (settlement: Pick<HumanSettlement, 'kind' | 'id'>): string => `${settlement.kind}:${settlement.id}`

const isDrifting = (region: DriftingRegion | null): region is DriftingRegion => region !== null && driftSpeedPerMs(region) > 0

/** The human settlements under the cloud at `at` (its stored region when static). */
const coveredAt = (region: DriftingRegion, starts_at: number, at: number, settlements: HumanSettlement[]): HumanSettlement[] => {
  const shape = regionAt(region, starts_at, at)
  return settlements.filter(settlement => regionContains(shape, settlement.coordinates))
}

/**
 * Start of a « Tempête radioactive » or a « Brume » (slice 053 §2): the effects come from the modifier cache (reloaded
 * after the commit). Each human player with a city or an outpost on the track (slice 071 §4: anywhere it will pass,
 * with its cover window; inside the region for a static one) gets a `world_event` report. A drifting event stores the
 * settlements covered at the start (`state.covered`) without radio lines: the report stands for them.
 */
export async function startEnvironment({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<WorldEventRecord> {
  const region = driftingRegionOf(event, worldEventScale())
  if (!region || !event.region) {
    return event
  }
  const settlements = await Factory.getRepository().world_event.listHumanSettlements()
  const drifting = isDrifting(region)
  const touched = drifting
    ? sweptCells(region, event.starts_at, event.ends_at, settlements.map(settlement => ({
      ...settlement.coordinates,
      settlement,
    }))).map(cell => cell.settlement)
    : settlements.filter(settlement => regionContains(region, settlement.coordinates))
  const by_player = new Map<string, HumanSettlement[]>()
  for (const settlement of touched) {
    by_player.set(settlement.player_id, [
      ...(by_player.get(settlement.player_id) ?? []),
      settlement,
    ])
  }
  for (const [
    player_id,
    locations,
  ] of by_player) {
    await createWorldEventReport({
      player_id,
      world_event_id: event.id,
      at,
      coordinates: event.region.center,
      metadata: {
        kind: 'environment',
        code: event.code,
        region: event.region,
        ends_at: event.ends_at,
        heading: drifting ? region.drift?.heading ?? null : null,
        locations: locations
          .map(location => {
            const window = drifting ? coverWindow(region, event.starts_at, event.ends_at, location.coordinates) : null
            return {
              name: location.name,
              coordinates: location.coordinates,
              ...(window ? window : {}),
            }
          })
          .sort((a, b) => (a.from ?? 0) - (b.from ?? 0)),
      },
    })
  }
  if (!drifting) {
    return event
  }
  return {
    ...event,
    state: {
      ...event.state,
      covered: coveredAt(region, event.starts_at, at, settlements).map(settlementKey),
    },
  }
}

/**
 * The mist left these settlements (slice 071 §3): the incoming attacks their owners can now see are pushed with
 * `movement:incoming`, as a new attack would be, after the commit and a modifier reload (an early finish leaves the
 * event in the cache until then). `notifyIncomingAttack` applies Détection and any other mist.
 */
function revealIncomingAfterCommit(settlements: HumanSettlement[]): void {
  if (settlements.length === 0) {
    return
  }
  Factory.afterCommit(() => {
    void (async () => {
      const repository = Factory.getRepository()
      await Factory.getWorldEventService().reloadModifiers()
      const by_player = new Map<string, HumanSettlement[]>()
      for (const settlement of settlements) {
        by_player.set(settlement.player_id, [
          ...(by_player.get(settlement.player_id) ?? []),
          settlement,
        ])
      }
      for (const [
        player_id,
        owned,
      ] of by_player) {
        const movements = await repository.movement.listIncomingAttacks({ player_id })
        for (const movement of movements) {
          const target = owned.find(settlement => settlement.coordinates.x === movement.destination.x && settlement.coordinates.y === movement.destination.y)
          if (!target) {
            continue
          }
          const arrive_at = movement.arrive_at ?? await resolveMovementArriveAt({
            movement_id: movement.id,
            job_queue: Factory.getJobQueue(),
          })
          if (arrive_at === null) {
            continue
          }
          await notifyIncomingAttack({
            defender_player_id: player_id,
            target_city_id: target.kind === 'city' ? target.id : null,
            movement_id: movement.id,
            arrive_at,
            coordinates: target.coordinates,
          })
        }
      }
    })().catch(err => Factory.getLogger('app:command:world-event:environment').error('mist reveal failed', { err }))
  })
}

/** Radio « MONDE » for the owner (slice 071 §4), after the commit. */
function emitCoverage(event: WorldEventRecord, change: 'reached' | 'left', settlements: HumanSettlement[]): void {
  if (settlements.length === 0) {
    return
  }
  Factory.afterCommit(() => {
    for (const settlement of settlements) {
      Factory.getEventBus().emit(AppEvent.WorldEventCoverage, {
        player_id: settlement.player_id,
        world_event_id: event.id,
        code: event.code,
        change,
        location: {
          kind: settlement.kind,
          id: settlement.id,
          name: settlement.name,
        },
        coordinates: settlement.coordinates,
      })
    }
  })
}

/**
 * The world-event tick's diff (slice 071 §4): for each active drifting storm or mist, the human settlements covered
 * now against `state.covered` of the previous tick. Newly covered ones get a « MONDE » radio line to their owner, the
 * ones left another, plus the incoming attacks a leaving mist uncovers. A missed tick only delays the lines.
 */
export async function trackEnvironmentCoverage({ at }: { at: number }): Promise<void> {
  const repository = Factory.getRepository()
  const scale = worldEventScale()
  const active = (await repository.world_event.listByStatuses([ 'active' ]))
    .filter(event => event.kind === 'environment' && event.starts_at <= at && at < event.ends_at && isDrifting(driftingRegionOf(event, scale)))
  if (active.length === 0) {
    return
  }
  const settlements = await repository.world_event.listHumanSettlements()
  const by_key = new Map(settlements.map(settlement => [
    settlementKey(settlement),
    settlement,
  ]))
  for (const candidate of active) {
    await runCommand('world-event:coverage', async () => {
      const event = await repository.world_event.getForUpdate(candidate.id)
      const region = event ? driftingRegionOf(event, scale) : null
      if (!event || event.status !== 'active' || !region) {
        return
      }
      const now_covered = coveredAt(region, event.starts_at, at, settlements)
      const now_keys = new Set(now_covered.map(settlementKey))
      const previous = event.state.covered
      if (previous) {
        const before = new Set(previous)
        emitCoverage(event, 'reached', now_covered.filter(settlement => !before.has(settlementKey(settlement))))
        const left = previous
          .filter(key => !now_keys.has(key))
          .map(key => by_key.get(key))
          .filter((settlement): settlement is HumanSettlement => settlement !== undefined)
        emitCoverage(event, 'left', left)
        if (event.code === 'mist') {
          revealIncomingAfterCommit(left)
        }
        if (now_keys.size === before.size && [ ...now_keys ].every(key => before.has(key))) {
          return
        }
      }
      await repository.world_event.update({
        ...event,
        state: {
          ...event.state,
          covered: [ ...now_keys ],
        },
      })
    }).catch(err => Factory.getLogger('app:command:world-event:environment').error('coverage failed', {
      world_event_id: candidate.id,
      err,
    }))
  }
}

/**
 * End (finish or cancellation) of an active mist (slice 071 §4): the incoming attacks into the settlements it still
 * covered are pushed to their owners.
 */
export async function releaseMist({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<void> {
  const region = driftingRegionOf(event, worldEventScale())
  if (event.code !== 'mist' || !region || event.starts_at > at) {
    return
  }
  const settlements = await Factory.getRepository().world_event.listHumanSettlements()
  revealIncomingAfterCommit(coveredAt(region, event.starts_at, Math.min(at, event.ends_at - 1), settlements))
}
