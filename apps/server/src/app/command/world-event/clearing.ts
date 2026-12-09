import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import { revealIncomingAfterCommit } from '#app/command/world-event/environment'
import { createWorldEventReport } from '#app/command/world-event/shared'
import {
  evaluateClearingTarget,
  findClearingCandidate,
  loadClearingContext,
} from '#app/query/world-event/clearing-targets'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { CLEARING_RANGE } from '#core/world-event/constant/rules'
import { WorldEventError } from '#core/world-event/error'
import { manhattan } from '#core/world-event/region'
import type { ClearingCost } from '#core/world-event/type'
import type { ClearingLaunchView } from '#core/world-event/view'
import { id } from '#shared/identification'

const REFUSAL_ERRORS = {
  'not-covered-yet': WorldEventError.CLEARING_NOT_COVERED,
  exists: WorldEventError.CLEARING_EXISTS,
  limit: WorldEventError.CLEARING_LIMIT,
  'not-enough-resources': CityError.NOT_ENOUGH_RESOURCES,
} as const

/**
 * `POST /world-event/:world_event_id/clearing` (slice 076 §5.2): an Ensemencement from an own city opens a Trouée in a
 * storm or a mist above the launching city, or an own or allied city or permanent outpost within 10 cells. One
 * transaction holding the event row: the checks in the spec's order, the stock debited, the `world_event_clearing` row,
 * the participation and the `clearings_launched` counter. After the commit: the modifier cache reload, the broadcast,
 * the notices, and for a mist the incoming attacks the Trouée uncovers.
 */
export async function launchClearing({
  player_id,
  world_event_id,
  city_id,
  target,
  at,
}: {
  player_id: string
  world_event_id: string
  city_id: string
  target: { kind: string, id: string }
  at: number
}): Promise<ClearingLaunchView> {
  return runCommand('world-event:clearing', async () => {
    const repository = Factory.getRepository()
    const event = await repository.world_event.getForUpdate(world_event_id)
    if (!event) {
      throw new Error(WorldEventError.NOT_FOUND)
    }
    const context = await loadClearingContext({
      event,
      player_id,
      city_id,
      at,
    })
    const candidate = await findClearingCandidate(context, target)
    if (manhattan(context.launch_coordinates, candidate.coordinates) > CLEARING_RANGE) {
      throw new Error(WorldEventError.CLEARING_OUT_OF_RANGE)
    }
    const evaluated = await evaluateClearingTarget(context, candidate, at)
    if (evaluated.reason || evaluated.ends_at === null) {
      throw new Error(REFUSAL_ERRORS[evaluated.reason ?? 'not-covered-yet'])
    }
    const cost: ClearingCost = evaluated.cost
    await repository.resource_stock.updateOne(context.stock.purchase({
      resource: {
        ...cost,
        water: 0,
      },
    }))
    const clearing_id = id()
    await repository.world_event.createClearing({
      id: clearing_id,
      world_event_id: event.id,
      player_id,
      launch_city_id: context.launch_city.id,
      target_kind: candidate.kind,
      target_id: candidate.id,
      center: candidate.coordinates,
      radius: context.radius,
      starts_at: at,
      ends_at: evaluated.ends_at,
      cost,
    })
    const { created } = await repository.world_event.addToParticipant({
      world_event_id: event.id,
      player_id,
      delta: {},
    })
    const recorder = Factory.getObjectiveRecorder()
    if (created) {
      await recorder.count({
        player_id,
        counter: 'world_events_participated',
      })
    }
    await recorder.count({
      player_id,
      counter: 'clearings_launched',
    })

    const launcher = await repository.player.get(player_id)
    if (candidate.owner_id !== player_id) {
      await createWorldEventReport({
        player_id: candidate.owner_id,
        world_event_id: event.id,
        at,
        coordinates: candidate.coordinates,
        metadata: {
          kind: 'clearing',
          code: event.code,
          by_player_name: launcher.name,
          target: {
            kind: candidate.kind,
            name: candidate.name,
            coordinates: candidate.coordinates,
          },
          radius: context.radius,
          starts_at: at,
          ends_at: evaluated.ends_at,
        },
      })
    }

    const ends_at = evaluated.ends_at
    Factory.afterCommit(() => {
      void Factory.getWorldEventService().reloadModifiers()
        .catch(err => Factory.getLogger('app:command:world-event:clearing').error('modifier reload failed', { err }))
        .finally(() => {
          const bus = Factory.getEventBus()
          bus.emit(AppEvent.WorldEventClearing, {
            world_event_id: event.id,
            clearing_id,
            center: candidate.coordinates,
            radius: context.radius,
            ends_at,
          })
          const notice = {
            world_event_id: event.id,
            code: event.code,
            change: 'opened' as const,
            target: {
              kind: candidate.kind,
              id: candidate.id,
              name: candidate.name,
              coordinates: candidate.coordinates,
            },
            ends_at,
          }
          bus.emit(AppEvent.WorldEventClearingNotice, {
            ...notice,
            player_id,
            by_player_name: null,
          })
          if (candidate.owner_id !== player_id) {
            bus.emit(AppEvent.WorldEventClearingNotice, {
              ...notice,
              player_id: candidate.owner_id,
              by_player_name: launcher.name,
            })
          }
        })
    })
    if (event.code === 'mist') {
      // The Trouée lifts the mist: the attacks it hid into the settlements inside are pushed to their owners.
      const settlements = await repository.world_event.listHumanSettlements()
      revealIncomingAfterCommit(settlements.filter(settlement => manhattan(settlement.coordinates, candidate.coordinates) <= context.radius))
    }

    const tags = await repository.alliance.listTagsByPlayerIds([ player_id ])
    return {
      clearing: {
        id: clearing_id,
        center: candidate.coordinates,
        radius: context.radius,
        starts_at: at,
        ends_at,
        player_name: launcher.name,
        alliance_tag: tags[0]?.tag ?? null,
        mine: true,
      },
      cost,
    }
  })
}
