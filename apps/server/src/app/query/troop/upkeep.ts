import { Factory } from '#app/factory'
import {
  gameHourMs,
  NO_READING_SHARES,
  readUpkeep,
  upkeepStateOf,
} from '#app/service/upkeep'
import {
  DESERTION_RATE_PER_HOUR,
  UPKEEP_SHORTAGE_GRACE_HOURS,
} from '#core/troop/constant/upkeep'
import {
  upkeepShareOfProduction,
  upkeepStatus,
} from '#core/troop/upkeep'
import type { UpkeepView } from '#core/troop/view'
import { now } from '#shared/time'

/**
 * `GET /troop/upkeep` (slice 077 §8): the Player's Upkeep read live with the tick's loader (so a Démobiliser or a
 * finished Réfectoire shows at once), with the Shortage state the tick stored.
 */
export async function getUpkeepView({ player_id }: { player_id: string }): Promise<UpkeepView> {
  Factory.getLogger('app:query:troop:upkeep').info('run')
  const at = now()
  const [
    readings,
    stored,
  ] = await Promise.all([
    readUpkeep({
      player_id,
      at,
    }),
    upkeepStateOf({
      player_id,
      at,
    }),
  ])
  const reading = readings.get(player_id)
  const rates = reading?.rates ?? {
    total: 0,
    en_ville: 0,
    en_campagne: 0,
    raw: 0,
  }
  const state = {
    ...stored,
    rate_per_hour: rates.total,
    mushroom_production_per_hour: reading?.production_per_hour ?? 0,
  }
  const hour_ms = gameHourMs()
  const status = upkeepStatus({
    state,
    at,
    game_hour_ms: hour_ms,
  })
  const shares = reading?.shares ?? NO_READING_SHARES
  const cells = new Map((await Factory.getRepository().cell.listByIds((reading?.cities ?? []).map(city => city.city.cell_id))).map(cell => [
    cell.id,
    cell.coordinates,
  ]))
  return {
    status,
    charge_from: state.charge_from,
    rate_per_hour: rates.total,
    raw_rate_per_hour: rates.raw,
    en_ville_per_hour: rates.en_ville,
    en_campagne_per_hour: rates.en_campagne,
    mushroom_production_per_hour: state.mushroom_production_per_hour,
    share: upkeepShareOfProduction(state),
    reserves_hours: shares.fed ? null : shares.reserves_hours,
    shortage_since: state.shortage_since,
    desertion_from: state.shortage_since === null ? null : state.shortage_since + UPKEEP_SHORTAGE_GRACE_HOURS * hour_ms,
    desertion_rate_per_hour: status === 'desertion'
      ? DESERTION_RATE_PER_HOUR * (1 - (state.desertion_pending.last_coverage ?? 0))
      : null,
    reductions: {
      rationing_level: reading?.levels.rationing_level ?? 0,
      field_rations_level: reading?.levels.field_rations_level ?? 0,
    },
    cities: (reading?.cities ?? []).map(city => ({
      city_id: city.city.id,
      name: city.city.name,
      coordinates: cells.get(city.city.cell_id) ?? {
        x: 0,
        y: 0,
      },
      share_per_hour: shares.shares.get(city.city.id) ?? 0,
      refectory_level: city.refectory_level,
    })),
  }
}
