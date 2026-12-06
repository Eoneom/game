import { Factory } from '#app/factory'
import { getOwnCity } from '#app/command/guild/shared'
import { BuildingCode } from '#core/building/constant/code'
import { BUILDING_MAX_LEVEL } from '#core/building/constant/max-level'
import { DefenseCode } from '#core/defense/constant/code'
import { DefenseService } from '#core/defense/service'
import { ExchangeResource } from '#core/exchange/value/resource'
import { exchange_lot_size } from '#core/exchange/constant/lot'
import type { FactionCode } from '#core/faction/constant/code'
import { GuildServiceCode } from '#core/guild/constant/code'
import {
  GUILD_BUILDINGS,
  GUILD_DEFENSES,
  GUILD_TECHNOLOGIES,
} from '#core/guild/constant/exclusive'
import {
  GUILD_SERVICE_MIN_REWARD,
  GUILD_TRANSFER_MIN_REWARD_RATE,
  REPAIR_SERVICE_WINDOW_MS,
  WORKSHOP_RAISE_COST_FACTOR,
} from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import type {
  ConvertibleResource,
  GuildJobParams,
  GuildJobWaiting,
} from '#core/guild/type'
import { PricingService } from '#core/pricing/service'
import { SiteService } from '#core/site/service'
import { TechnologyCode } from '#core/technology/constant/code'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import type { Resource } from '#shared/resource'

type Raw = Record<string, unknown>

const invalid = (): never => {
  throw new Error(GuildError.INVALID_PARAMS)
}

const int = (value: unknown, min: number, max: number): number => {
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) {
    return invalid()
  }
  return n
}

const text = (value: unknown): string => typeof value === 'string' && value.length > 0 ? value : invalid()

const coordinates = (value: unknown): Coordinates => {
  const raw = (value ?? {}) as Raw
  return {
    x: int(raw.x, 1, 10_000),
    y: int(raw.y, 1, 10_000),
  }
}

const CONVERTIBLE: ConvertibleResource[] = [
  'plastic',
  'mushroom',
  'plasma',
]

const convertible = (value: unknown): ConvertibleResource => CONVERTIBLE.includes(value as ConvertibleResource)
  ? value as ConvertibleResource
  : invalid()

const amounts = (value: unknown): { plastic: number, mushroom: number, plasma: number } => {
  const raw = (value ?? {}) as Raw
  const result = {
    plastic: int(raw.plastic ?? 0, 0, 100_000_000),
    mushroom: int(raw.mushroom ?? 0, 0, 100_000_000),
    plasma: int(raw.plasma ?? 0, 0, 100_000_000),
  }
  if (result.plastic + result.mushroom + result.plasma <= 0) {
    return invalid()
  }
  return result
}

const resource = (value: Partial<Resource>): Resource => ({
  plastic: value.plastic ?? 0,
  mushroom: value.mushroom ?? 0,
  plasma: value.plasma ?? 0,
  water: value.water ?? 0,
})

interface ValidatedParams {
  params: GuildJobParams
  /** Resources held besides the water reward. */
  held: Resource
  /** City the held resources come from (defaults to the payer city). */
  held_city_id?: string
  waiting_for: GuildJobWaiting
  min_reward: number
}

/** Water value of resources at the faction's last Bourse prices; `null` when a needed price is missing. */
async function waterValue(faction_code: FactionCode, cost: Resource): Promise<number | null> {
  const repository = Factory.getRepository()
  let total = 0
  for (const [
    key,
    exchange,
  ] of [
      [
        'plastic',
        ExchangeResource.PLASTIC,
      ],
      [
        'mushroom',
        ExchangeResource.MUSHROOM,
      ],
      [
        'plasma',
        ExchangeResource.PLASMA,
      ],
    ] as const) {
    if (cost[key] <= 0) {
      continue
    }
    const last = await repository.exchange.lastTrade({
      faction_code,
      resource: exchange,
    })
    if (!last) {
      return null
    }
    total += cost[key] / exchange_lot_size[exchange] * last.price
  }
  return Math.ceil(total)
}

async function cellOf(target: Coordinates): Promise<string> {
  const cell = await Factory.getRepository().cell.getCell({ coordinates: target }).catch(() => invalid())
  return cell.id
}

/** Parameters of `service` checked against the requester's world (§3), with what they hold and wait for. */
export async function validateGuildParams({
  service,
  raw,
  requester_id,
  faction_code,
  at,
}: {
  service: GuildServiceCode
  raw: Raw
  requester_id: string
  faction_code: FactionCode
  at: number
}): Promise<ValidatedParams> {
  const repository = Factory.getRepository()
  const min_reward = GUILD_SERVICE_MIN_REWARD[service]
  const none = resource({})
  const ownCity = async (value: unknown) => {
    const city = await getOwnCity({
      player_id: requester_id,
      city_id: text(value),
    }).catch(() => invalid())
    return city
  }

  switch (service) {
  case GuildServiceCode.ASSISTED_BUILD: {
    const city = await ownCity(raw.city_id)
    return {
      params: {
        service,
        city_id: city.id,
        hours: int(raw.hours, 6, 48),
        engineers: int(raw.engineers, 2, 10),
      },
      held: none,
      waiting_for: {
        city_id: city.id,
        cell_id: city.cell_id,
        stay_since: null,
      },
      min_reward,
    }
  }
  case GuildServiceCode.RAISE: {
    const city = await ownCity(raw.city_id)
    const building_code = text(raw.building_code) as BuildingCode
    // Slice 074: a raised Agrandissement level would add 50 levels to the cap for free.
    if (!Object.values(BuildingCode).includes(building_code) || GUILD_BUILDINGS[building_code] || building_code === BuildingCode.CITY_EXTENSION) {
      return invalid()
    }
    const building = await repository.building.get({
      city_id: city.id,
      code: building_code,
    })
    const raised = await repository.guild.listRaisedCodes(city.id)
    if (raised.includes(building_code)) {
      throw new Error(GuildError.ALREADY_RAISED)
    }
    const max = BUILDING_MAX_LEVEL[building_code]
    if ((max !== undefined && building.level < max) || building.level < 1) {
      throw new Error(GuildError.NOT_AT_MAX)
    }
    const { resource: cost } = PricingService.getBuildingLevelCost({
      code: building_code,
      level: building.level,
      architecture_level: 0,
    })
    return {
      params: {
        service,
        city_id: city.id,
        building_code,
      },
      held: resource({
        plastic: cost.plastic * WORKSHOP_RAISE_COST_FACTOR,
        mushroom: cost.mushroom * WORKSHOP_RAISE_COST_FACTOR,
        plasma: cost.plasma * WORKSHOP_RAISE_COST_FACTOR,
      }),
      held_city_id: city.id,
      waiting_for: { city_id: city.id },
      min_reward,
    }
  }
  case GuildServiceCode.KNOWLEDGE_TRANSFER: {
    const technology_code = text(raw.technology_code) as TechnologyCode
    if (!Object.values(TechnologyCode).includes(technology_code) || GUILD_TECHNOLOGIES[technology_code]) {
      return invalid()
    }
    const requester_level = await repository.technology.getLevel({
      player_id: requester_id,
      code: technology_code,
    })
    const { resource: cost } = PricingService.getTechnologyLevelCost({
      code: technology_code,
      level: requester_level + 1,
      research_lab_level: 0,
    })
    const value = await waterValue(faction_code, cost)
    return {
      params: {
        service,
        technology_code,
        requester_level,
      },
      held: none,
      waiting_for: {},
      min_reward: value === null ? min_reward : Math.max(1, Math.ceil(value * GUILD_TRANSFER_MIN_REWARD_RATE)),
    }
  }
  case GuildServiceCode.RESEARCH_AGREEMENT: {
    const requester = await repository.guild.getMembership(requester_id)
    if ((requester.state.research_agreement?.until ?? 0) > at) {
      throw new Error(GuildError.SERVICE_REQUIREMENT)
    }
    return {
      params: {
        service,
        days: int(raw.days, 3, 14),
      },
      held: none,
      waiting_for: {},
      min_reward,
    }
  }
  case GuildServiceCode.ORDER: {
    const city = await ownCity(raw.city_id)
    return {
      params: {
        service,
        city_id: city.id,
        resources: amounts(raw.resources),
      },
      held: none,
      waiting_for: {
        city_id: city.id,
        cell_id: city.cell_id,
      },
      min_reward,
    }
  }
  case GuildServiceCode.CONVERSION: {
    const city = await ownCity(raw.city_id)
    const from = convertible(raw.from)
    const to = convertible(raw.to)
    if (from === to) {
      return invalid()
    }
    const amount = int(raw.amount, 1, 100_000_000)
    return {
      params: {
        service,
        city_id: city.id,
        from,
        to,
        amount,
      },
      held: resource({ [from]: amount }),
      held_city_id: city.id,
      waiting_for: {
        city_id: city.id,
        cell_id: city.cell_id,
      },
      min_reward,
    }
  }
  case GuildServiceCode.TRANSPORT: {
    const origin = await ownCity(raw.origin_city_id)
    // The destination is named by its coordinates (any city of the faction) or by id.
    const destination = raw.destination
      ? await repository.city.searchByCell({ cell_id: await cellOf(coordinates(raw.destination)) }) ?? invalid()
      : await repository.city.get(text(raw.destination_city_id)).catch(() => invalid())
    const owner = await repository.player.get(destination.player_id)
    if (destination.id === origin.id || owner.faction_code !== faction_code || owner.system_controlled) {
      return invalid()
    }
    const goods = amounts(raw.resources)
    return {
      params: {
        service,
        origin_city_id: origin.id,
        destination_city_id: destination.id,
        resources: goods,
      },
      held: resource(goods),
      held_city_id: origin.id,
      waiting_for: {
        stage: 'pickup',
        cell_id: origin.cell_id,
        city_id: destination.id,
      },
      min_reward,
    }
  }
  case GuildServiceCode.REPATRIATION: {
    const city = await ownCity(raw.city_id)
    const source = coordinates(raw.source)
    const source_cell_id = await cellOf(source)
    const outpost = await repository.outpost.searchByCell({ cell_id: source_cell_id })
    let source_kind: 'outpost' | 'wreckage'
    if (outpost?.isOwnedBy(requester_id)) {
      source_kind = 'outpost'
    } else {
      if (!await Factory.getFogPort().knows({
        player_id: requester_id,
        coordinates: source,
      })) {
        return invalid()
      }
      source_kind = 'wreckage'
    }
    return {
      params: {
        service,
        source,
        source_kind,
        city_id: city.id,
      },
      held: none,
      waiting_for: {
        stage: 'pickup',
        cell_id: source_cell_id,
        city_id: city.id,
      },
      min_reward,
    }
  }
  case GuildServiceCode.PAID_REINFORCEMENT: {
    const city = await ownCity(raw.city_id)
    return {
      params: {
        service,
        city_id: city.id,
        min_power: int(raw.min_power, 1, 100_000_000),
        hours: int(raw.hours, 6, 48),
      },
      held: none,
      waiting_for: {
        city_id: city.id,
        cell_id: city.cell_id,
        stay_since: null,
      },
      min_reward,
    }
  }
  case GuildServiceCode.COMMISSIONED_RAID: {
    const target = coordinates(raw.target)
    const cell_id = await cellOf(target)
    const city = await repository.city.searchByCell({ cell_id })
    if (!city) {
      return invalid()
    }
    const owner = await repository.player.get(city.player_id)
    if (owner.faction_code === faction_code) {
      return invalid()
    }
    return {
      params: {
        service,
        target_city_id: city.id,
      },
      held: none,
      waiting_for: {
        city_id: city.id,
        cell_id,
        target_player_id: owner.id,
      },
      min_reward,
    }
  }
  case GuildServiceCode.REPAIR: {
    const city = await ownCity(raw.city_id)
    const requester = await repository.guild.getMembership(requester_id)
    const window = scaleGameDurationMs(REPAIR_SERVICE_WINDOW_MS)
    const lost: Partial<Record<DefenseCode, number>> = {}
    for (const entry of requester.state.defense_losses ?? []) {
      if (entry.city_id !== city.id || at - entry.at > window) {
        continue
      }
      for (const [
        code,
        count,
      ] of Object.entries(entry.lost) as [DefenseCode, number][]) {
        lost[code] = (lost[code] ?? 0) + count
      }
    }
    if (Object.values(lost).every(count => !count)) {
      throw new Error(GuildError.SERVICE_REQUIREMENT)
    }
    return {
      params: {
        service,
        city_id: city.id,
        lost,
      },
      held: none,
      waiting_for: {
        city_id: city.id,
        cell_id: city.cell_id,
        stay_since: null,
      },
      min_reward,
    }
  }
  case GuildServiceCode.FORTIFICATION: {
    const city = await ownCity(raw.city_id)
    const defense_code = text(raw.defense_code) as DefenseCode
    if (!Object.values(DefenseCode).includes(defense_code) || GUILD_DEFENSES[defense_code]) {
      return invalid()
    }
    DefenseService.assertInRoster({
      faction_code,
      defense_code,
    })
    const count = int(raw.count, 1, 10_000)
    const { resource: cost } = PricingService.getDefenseCost({
      code: defense_code,
      count,
      city_wall_level: 0,
    })
    return {
      params: {
        service,
        city_id: city.id,
        defense_code,
        count,
      },
      held: resource(cost),
      held_city_id: city.id,
      waiting_for: {
        city_id: city.id,
        cell_id: city.cell_id,
        complete_at: null,
      },
      min_reward,
    }
  }
  case GuildServiceCode.COMMISSIONED_EXPEDITION: {
    const target = coordinates(raw.coordinates)
    const cell_id = await cellOf(target)
    const sites = await repository.site.listOnCell({ cell_id })
    const site = sites.find(candidate => candidate.kind === 'public' && SiteService.isActive(candidate, at))
    if (!site) {
      return invalid()
    }
    return {
      params: {
        service,
        site_id: site.id,
        coordinates: target,
      },
      held: none,
      waiting_for: { cell_id },
      min_reward,
    }
  }
  case GuildServiceCode.SCOUTING: {
    const target = coordinates(raw.coordinates)
    return {
      params: {
        service,
        coordinates: target,
        radius: int(raw.radius, 1, 10),
      },
      held: none,
      waiting_for: { cell_id: await cellOf(target) },
      min_reward,
    }
  }
  case GuildServiceCode.COMMISSIONED_SPY: {
    const target = coordinates(raw.target)
    const cell_id = await cellOf(target)
    const [
      city,
      outpost,
    ] = await Promise.all([
      repository.city.searchByCell({ cell_id }),
      repository.outpost.searchByCell({ cell_id }),
    ])
    const owner_id = city?.player_id ?? outpost?.player_id
    if (!owner_id) {
      return invalid()
    }
    const owner = await repository.player.get(owner_id)
    if (owner.faction_code === faction_code) {
      return invalid()
    }
    return {
      params: {
        service,
        target,
        target_player_id: owner.id,
      },
      held: none,
      waiting_for: {
        cell_id,
        target_player_id: owner.id,
      },
      min_reward,
    }
  }
  case GuildServiceCode.SALVAGE: {
    const city = await ownCity(raw.city_id)
    const cell = coordinates(raw.cell)
    const cell_id = await cellOf(cell)
    return {
      params: {
        service,
        cell,
        city_id: city.id,
      },
      held: none,
      waiting_for: {
        stage: 'pickup',
        cell_id,
        city_id: city.id,
      },
      min_reward,
    }
  }
  }
}
