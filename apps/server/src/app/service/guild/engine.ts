import { Factory } from '#adapter/factory'
import type {
  GuildPort,
  GuildTransportOutcome,
} from '#app/port/guild'
import type { SpyReportEntry } from '#app/port/repository/report'
import {
  guildAllowsEmptyTransport,
  guildAllowsReinforce,
  guildAttackFinished,
  guildCollected,
  guildDefensesLost,
  guildDeliveryLost,
  guildIsDelivery,
  guildExpeditionResolved,
  guildExploreArrived,
  guildSpySucceeded,
  guildStationed,
  guildTransportArrived,
} from '#app/command/guild/trigger'
import { BuildingCode } from '#core/building/constant/code'
import type { BattleWinner } from '#core/combat/value/battle-winner'
import type { DefenseCode } from '#core/defense/constant/code'
import {
  GUILD_BUILDINGS,
  type GuildExclusiveKind,
  isExclusiveDormant,
} from '#core/guild/constant/exclusive'
import {
  ENGINEER_SPEED_CAP,
  ENGINEER_SPEED_EACH,
} from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import type { GuildCode } from '#core/guild/constant/code'
import type { FactionCode } from '#core/faction/constant/code'
import { guildName } from '#content/guilds/index'
import {
  GuildService,
  NEUTRAL_GUILD_BONUSES,
} from '#core/guild/service'
import type { GuildBonuses } from '#core/guild/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import type { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'
import { now } from '#shared/time'

const GUILD_TECHNOLOGY_CODES = [
  TechnologyCode.BUILDERS_PREFAB,
  TechnologyCode.SCHOLARS_REVERSE,
  TechnologyCode.SCHOLARS_METHOD,
  TechnologyCode.DIGGERS_STRATIGRAPHY,
] as const

/** The guild engine of slice 056 behind the port. */
export class EngineGuildPort implements GuildPort {
  async bonuses({ player_id }: { player_id: string }): Promise<GuildBonuses> {
    const repository = Factory.getRepository()
    const membership = await repository.guild.getMembership(player_id)
    if (membership.guild_code === null) {
      return GuildService.bonuses({
        membership,
        at: now(),
      })
    }
    const technologies = await repository.technology.list({
      player_id,
      codes: [ ...GUILD_TECHNOLOGY_CODES ],
    })
    return GuildService.bonuses({
      membership,
      technology_levels: Object.fromEntries(technologies.map(technology => [
        technology.code,
        technology.level,
      ])),
      at: now(),
    })
  }

  async bonusesOf({
    players,
    at,
  }: { players: { player_id: string, technology_levels: Partial<Record<TechnologyCode, number>> }[], at: number }): Promise<Map<string, GuildBonuses>> {
    const memberships = new Map((await Factory.getRepository().guild.listMemberships(players.map(({ player_id }) => player_id)))
      .map(membership => [
        membership.player_id,
        membership,
      ]))
    return new Map(players.map(({
      player_id,
      technology_levels,
    }) => {
      const membership = memberships.get(player_id)
      return [
        player_id,
        membership
          ? GuildService.bonuses({
            membership,
            technology_levels: membership.guild_code === null
              ? {}
              : Object.fromEntries(GUILD_TECHNOLOGY_CODES.map(code => [
                code,
                technology_levels[code] ?? 0,
              ])),
            at,
          })
          : NEUTRAL_GUILD_BONUSES,
      ]
    }))
  }

  async membershipOf({ player_id }: { player_id: string }): Promise<{ faction_code: FactionCode, guild_code: GuildCode | null }> {
    const membership = await Factory.getRepository().guild.getMembership(player_id)
    return {
      faction_code: membership.faction_code,
      guild_code: membership.guild_code,
    }
  }

  async profile({ player_id }: { player_id: string }): Promise<{ guild_code: GuildCode, name: string, delivered: number } | null> {
    const membership = await Factory.getRepository().guild.getMembership(player_id)
    if (membership.system_controlled || (membership.guild_code === null && membership.state.delivered === 0)) {
      return null
    }
    return membership.guild_code
      ? {
        guild_code: membership.guild_code,
        name: guildName(membership.faction_code, membership.guild_code),
        delivered: membership.state.delivered,
      }
      : null
  }

  async assertUsable({
    player_id,
    kind,
    code,
  }: { player_id: string, kind: GuildExclusiveKind, code: string }): Promise<void> {
    const membership = await Factory.getRepository().guild.getMembership(player_id)
    if (isExclusiveDormant(kind, code, membership.guild_code)) {
      throw new Error(GuildError.DORMANT)
    }
  }

  async buildingLevel({
    city_id,
    code,
  }: { city_id: string, code: BuildingCode }): Promise<number> {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    const membership = await repository.guild.getMembership(city.player_id)
    if (GUILD_BUILDINGS[code] !== membership.guild_code) {
      return 0
    }
    return repository.building.getLevel({
      city_id,
      code,
    })
  }

  async relayLevel({
    player_id,
    origin,
    destination,
  }: { player_id: string, origin: Coordinates, destination: Coordinates }): Promise<number> {
    const repository = Factory.getRepository()
    const membership = await repository.guild.getMembership(player_id)
    if (membership.guild_code !== GUILD_BUILDINGS[BuildingCode.HAULERS_RELAY]) {
      return 0
    }
    let best = 0
    for (const coordinates of [
      origin,
      destination,
    ]) {
      const cell = await repository.cell.getCell({ coordinates }).catch(() => null)
      const city = cell ? await repository.city.searchByCell({ cell_id: cell.id }) : null
      if (city?.isOwnedBy(player_id)) {
        best = Math.max(best, await repository.building.getLevel({
          city_id: city.id,
          code: BuildingCode.HAULERS_RELAY,
        }))
      }
    }
    return best
  }

  async engineerSpeed({ city_id }: { city_id: string }): Promise<number> {
    const repository = Factory.getRepository()
    const city = await repository.city.get(city_id)
    const [
      own,
      foreign,
    ] = await Promise.all([
      repository.troop.listInCell({
        cell_id: city.cell_id,
        player_id: city.player_id,
      }),
      repository.troop.listReinforcementsInCell({
        cell_id: city.cell_id,
        host_player_id: city.player_id,
      }),
    ])
    const engineers = [
      ...own,
      ...foreign,
    ]
      .filter(troop => troop.movement_id === null && troop.code === TroopCode.BUILDERS_ENGINEER)
      .reduce((sum, troop) => sum + troop.count, 0)
    return 1 + Math.min(ENGINEER_SPEED_CAP, ENGINEER_SPEED_EACH * engineers)
  }

  async raisedCodes({ city_id }: { city_id: string }): Promise<string[]> {
    return Factory.getRepository().guild.listRaisedCodes(city_id)
  }

  async allowsEmptyTransport(args: { player_id: string, destination: Coordinates }): Promise<boolean> {
    return guildAllowsEmptyTransport(args)
  }

  async allowsReinforce(args: { player_id: string, city_id: string }): Promise<boolean> {
    return guildAllowsReinforce(args)
  }

  async onTransportArrived(args: { player_id: string, movement: MovementEntity, troops: TroopEntity[], arrived_at: number }): Promise<GuildTransportOutcome | null> {
    return guildTransportArrived(args)
  }

  async onCollected(args: { player_id: string, movement: MovementEntity, troops: TroopEntity[], collected: Resource, arrived_at: number }): Promise<boolean> {
    return guildCollected(args)
  }

  async onStationed(args: { player_id: string, city_id: string, arrived_at: number }): Promise<void> {
    return guildStationed(args)
  }

  async isDelivery(args: { player_id: string, movement_id: string }): Promise<boolean> {
    return guildIsDelivery(args)
  }

  async onDeliveryLost(args: { player_id: string, movement_id: string, at: number }): Promise<void> {
    return guildDeliveryLost(args)
  }

  async onAttackFinished(args: { player_id: string, target_city_id: string | null, winner: BattleWinner, at: number }): Promise<void> {
    return guildAttackFinished(args)
  }

  async onSpySucceeded(args: { player_id: string, target_cell_id: string, entry: SpyReportEntry, at: number }): Promise<void> {
    return guildSpySucceeded(args)
  }

  async onExpeditionResolved(args: { player_id: string, site_id: string, fragment_ids: string[], at: number }): Promise<void> {
    return guildExpeditionResolved(args)
  }

  async onExploreArrived(args: { player_id: string, destination: Coordinates, at: number }): Promise<void> {
    return guildExploreArrived(args)
  }

  async onDefensesLost(args: { player_id: string, city_id: string, lost: Partial<Record<DefenseCode, number>>, at: number }): Promise<Partial<Record<DefenseCode, number>>> {
    return guildDefensesLost(args)
  }
}
