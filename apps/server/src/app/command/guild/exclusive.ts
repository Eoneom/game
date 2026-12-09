import { Factory } from '#app/factory'
import { isKnownTo } from '#app/port/fog'
import { WorldError } from '#core/world/error'
import { WreckageSource } from '#core/wreckage/type'
import { runCommand } from '#command/run'
import { raiseBuilding } from '#app/command/guild/board'
import {
  NO_RESOURCE,
  getOwnCity,
  takeFromCity,
} from '#app/command/guild/shared'
import { planMovementRoute } from '#app/command/troop/movement/route'
import { WorldCellCache } from '#app/query/world/world-cells'
import { BuildingCode } from '#core/building/constant/code'
import { AppEvent } from '#core/events'
import { GuildCode } from '#core/guild/constant/code'
import {
  HOUSE_DAILY_UNITS_PER_LEVEL,
  MAPPER_COOLDOWN_MS,
  ROAD_COOLDOWN_MS,
  ROAD_MAX_CELLS,
  ROAD_RELAY_LEVEL,
} from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import { GuildService } from '#core/guild/service'
import type { ConvertibleResource } from '#core/guild/type'
import { objectivePeriod } from '#core/objective/period'
import { SiteService } from '#core/site/service'
import { decodePath } from '#core/world/path/encoding'
import {
  FEATURE_BITS,
  Feature,
} from '#core/world/value/feature'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { now } from '#shared/time'

async function assertMember(player_id: string, guild_code: GuildCode) {
  const membership = await Factory.getRepository().guild.getMembership(player_id)
  if (membership.guild_code !== guild_code) {
    throw new Error(GuildError.NOT_MEMBER)
  }
  return membership
}

/**
 * Maison de négoce (§3 Marchands): plastic, mushroom and plasma into one another at (60 + 3 × level) % of their value
 * (plasma counts 4 ×), at most 20 000 units per level per day (the day turns at 04:00 Europe/Paris).
 */
export async function convertInHouse({
  player_id,
  city_id,
  from,
  to,
  amount,
}: {
  player_id: string
  city_id: string
  from: ConvertibleResource
  to: ConvertibleResource
  amount: number
}): Promise<{ received: number }> {
  return runCommand('guild:house:convert', async () => {
    const repository = Factory.getRepository()
    const membership = await assertMember(player_id, GuildCode.MERCHANTS)
    const city = await getOwnCity({
      player_id,
      city_id,
    })
    const valid = [
      'plastic',
      'mushroom',
      'plasma',
    ]
    if (!valid.includes(from) || !valid.includes(to) || from === to || !Number.isInteger(amount) || amount <= 0) {
      throw new Error(GuildError.INVALID_PARAMS)
    }
    const level = await repository.building.getLevel({
      city_id,
      code: BuildingCode.MERCHANTS_HOUSE,
    })
    if (level < 1) {
      throw new Error(GuildError.BUILDING_REQUIRED)
    }
    const at = now()
    const day = objectivePeriod({
      at,
      kind: 'daily',
    }).key
    const used = membership.state.house_day === day ? membership.state.house_used ?? 0 : 0
    if (used + amount > HOUSE_DAILY_UNITS_PER_LEVEL * level) {
      throw new Error(GuildError.CONVERSION_LIMIT)
    }
    const received = GuildService.convert({
      from,
      to,
      amount,
      house_level: level,
    })
    await takeFromCity({
      city,
      resource: {
        ...NO_RESOURCE,
        [from]: amount 
      },
    })
    const stock = await repository.resource_stock.getByCellId({ cell_id: city.cell_id })
    await repository.resource_stock.updateOne(stock.refund({
      resource: {
        ...NO_RESOURCE,
        [to]: received 
      } 
    }))
    await repository.guild.saveMembership({
      ...membership,
      state: {
        ...membership.state,
        house_day: day,
        house_used: used + amount,
      },
    })
    return { received }
  })
}

/** « Surélévation » on one of the member's own buildings (§3 Atelier d'architecture), paid now. */
export async function raiseOwnBuilding({
  player_id,
  city_id,
  building_code,
}: {
  player_id: string
  city_id: string
  building_code: BuildingCode
}): Promise<void> {
  return runCommand('guild:raise', async () => {
    const repository = Factory.getRepository()
    const membership = await assertMember(player_id, GuildCode.BUILDERS)
    await getOwnCity({
      player_id,
      city_id,
    })
    if (!Object.values(BuildingCode).includes(building_code)) {
      throw new Error(GuildError.INVALID_PARAMS)
    }
    const levels = await repository.building.getMaxLevelsForPlayer({ player_id })
    await raiseBuilding({
      raiser: membership,
      workshop_level: levels[BuildingCode.BUILDERS_WORKSHOP] ?? 0,
      city_id,
      building_code,
      at: now(),
      paid: false,
    })
  })
}

/**
 * « Tracer une route » (§3 Convoyeurs, with slice 055): from a city whose Relais routier is level 3 or more, the
 * fastest path to `destination` (at most 10 cells after the city) gets the `road` feature, once per week. The terrain
 * cache, the path finder and the `/world/terrain` ETag (`road_revision`) follow at once.
 */
export async function layGuildRoad({
  player_id,
  city_id,
  destination,
}: {
  player_id: string
  city_id: string
  destination: Coordinates
}): Promise<{ cells: Coordinates[], road_revision: number }> {
  const result = await runCommand('guild:road', async () => {
    const repository = Factory.getRepository()
    const membership = await assertMember(player_id, GuildCode.HAULERS)
    const city = await getOwnCity({
      player_id,
      city_id,
    })
    const level = await repository.building.getLevel({
      city_id,
      code: BuildingCode.HAULERS_RELAY,
    })
    if (level < ROAD_RELAY_LEVEL) {
      throw new Error(GuildError.BUILDING_REQUIRED)
    }
    const at = now()
    if ((membership.state.road_used_at ?? 0) + scaleGameDurationMs(ROAD_COOLDOWN_MS) > at) {
      throw new Error(GuildError.ON_COOLDOWN)
    }
    const origin = (await repository.cell.getById(city.cell_id)).coordinates
    const route = await planMovementRoute({
      origin,
      destination,
      player_id,
    }).catch(() => {
      throw new Error(GuildError.INVALID_ROAD)
    })
    const cells = decodePath(route.path)
    if (route.steps < 1 || route.steps > ROAD_MAX_CELLS) {
      throw new Error(GuildError.INVALID_ROAD)
    }
    // Roads are traced over known cells only (slice 064).
    const viewer = await Factory.getFogPort().viewer(player_id)
    if (cells.some(coordinates => !isKnownTo(viewer, coordinates))) {
      throw new Error(WorldError.CELL_UNKNOWN)
    }
    const cell_entities = await Promise.all(cells.map(coordinates => repository.cell.getCell({ coordinates })))
    const road_revision = await repository.guild.layRoad({
      cell_ids: cell_entities.map(cell => cell.id),
      road_flag: FEATURE_BITS[Feature.ROAD],
    })
    await repository.guild.saveMembership({
      ...membership,
      state: {
        ...membership.state,
        road_used_at: at,
      },
    })
    return {
      cells,
      road_revision,
    }
  })
  // The world kept in memory reloads with the new road (terrain arrays and path finder).
  WorldCellCache.reset()
  Factory.getEventBus().emit(AppEvent.WorldRoadsUpdated, { road_revision: result.road_revision })
  return result
}

/**
 * Cartothèque (§3 Fouilleurs): once per week, the exact cells of up to `level` of the member's private chain sites
 * become explored (they show on the map instead of a bearing in the Journal).
 */
export async function revealWithMapper({
  player_id,
  city_id,
}: {
  player_id: string
  city_id: string
}): Promise<{ revealed: number }> {
  return runCommand('guild:mapper', async () => {
    const repository = Factory.getRepository()
    const membership = await assertMember(player_id, GuildCode.DIGGERS)
    await getOwnCity({
      player_id,
      city_id,
    })
    const level = await repository.building.getLevel({
      city_id,
      code: BuildingCode.DIGGERS_MAPPER,
    })
    if (level < 1) {
      throw new Error(GuildError.BUILDING_REQUIRED)
    }
    const at = now()
    if ((membership.state.mapper_used_at ?? 0) + scaleGameDurationMs(MAPPER_COOLDOWN_MS) > at) {
      throw new Error(GuildError.ON_COOLDOWN)
    }
    const viewer = await Factory.getFogPort().viewer(player_id)
    const hidden = (await repository.site.listVisible({
      player_id,
      at,
    })).filter(site => site.kind !== 'public' && site.owner_player_id === player_id
      && SiteService.isVisibleTo(site, player_id, at) && !isKnownTo(viewer, site.coordinates))
    const chosen = hidden.slice(0, level)
    if (chosen.length > 0) {
      // Through the fog's reveal (slice 064): sightings, contacts, counters and wreckage like any other reveal.
      await Factory.getFogPort().reveal({
        player_id,
        cells: chosen.map(site => site.coordinates),
        cell_ids: chosen.map(site => site.cell_id),
        at,
        source: 'guild',
        wreckage: WreckageSource.EXPLORATION,
      })
    }
    await repository.guild.saveMembership({
      ...membership,
      state: {
        ...membership.state,
        mapper_used_at: at,
      },
    })
    return { revealed: chosen.length }
  })
}
