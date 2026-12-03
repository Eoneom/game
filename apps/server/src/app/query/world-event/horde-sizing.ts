import { Factory } from '#adapter/factory'
import type { HumanSettlement } from '#app/port/repository/world-event'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingService } from '#core/building/service'
import type { BattleStack } from '#core/combat/type/battle-stack'
import { TroopCode } from '#core/troop/constant/code'
import {
  boneCarts,
  cityPower,
  hordeComposition,
  hordePower,
  lootableTotal,
} from '#core/world-event/horde'

type Stack = { code: TroopCode, count: number }

const toStacks = (counts: Partial<Record<TroopCode, number>>): Stack[] => Object.entries(counts)
  .filter(([
    , count,
  ]) => (count ?? 0) > 0)
  .map(([
    code,
    count,
  ]) => ({
    code: code as TroopCode,
    count: count as number,
  }))

/** City power, horde size, composition and strategy of one targeted city, from its state now. */
export async function sizeHordeFor({
  city,
  wave,
  difficulty,
  city_count,
  horde_player_id,
}: {
  city: HumanSettlement
  wave: number
  difficulty: number
  city_count: number
  horde_player_id: string | null
}): Promise<{ city_power: number, horde_power: number, troops: Stack[], defender_stacks: BattleStack[] }> {
  const repository = Factory.getRepository()
  const [
    cell_troops,
    defenses,
    empire,
    stock,
    shelter_level,
  ] = await Promise.all([
    repository.troop.listAllInCell({ cell_id: city.cell_id }),
    repository.defense.listByCity({ city_id: city.id }),
    repository.troop.sumCountsByCodeForPlayer({ player_id: city.player_id }),
    repository.resource_stock.getByCellId({ cell_id: city.cell_id }).catch(() => null),
    repository.building.getLevel({
      city_id: city.id,
      code: BuildingCode.UNDERGROUND_SHELTER,
    }).catch(() => 0),
  ])
  const stationed = cell_troops.filter(troop => troop.player_id === city.player_id && troop.movement_id === null && troop.count > 0)
  const reinforcements = cell_troops.filter(troop => troop.player_id !== city.player_id
    && troop.player_id !== horde_player_id
    && troop.movement_id === null
    && troop.count > 0)
  const defense_stacks = defenses.filter(defense => defense.count > 0)
  // Slice 070: the militia fights the horde and counts in its size.
  const militia = await Factory.getOccupationPort().militiaFor({
    kind: 'city',
    id: city.id,
  }, Date.now())
  const city_power = cityPower({
    stationed,
    reinforcements,
    defenses: defense_stacks,
    militia,
    empire_troops: toStacks(empire),
    city_count,
  })
  const horde_power = hordePower({
    city_power,
    wave,
    difficulty,
  })
  const lootable = stock
    ? lootableTotal({
      plastic: stock.plastic,
      mushroom: stock.mushroom,
      plasma: stock.plasma,
      water: stock.water,
    }, BuildingService.getShelteredResources({ level: shelter_level }))
    : 0
  const carts = boneCarts(lootable)
  const troops = [
    ...hordeComposition(horde_power),
    ...(carts > 0
      ? [
        {
          code: TroopCode.BONE_CART,
          count: carts,
        },
      ]
      : []),
  ]
  const defender_stacks: BattleStack[] = [
    ...[
      ...stationed,
      ...reinforcements,
    ].map(troop => ({
      kind: 'troop' as const,
      code: troop.code,
      count: troop.count,
    })),
    ...defense_stacks.map(defense => ({
      kind: 'defense' as const,
      code: defense.code,
      count: defense.count,
    })),
    ...(militia > 0
      ? [ {
        kind: 'militia' as const,
        count: militia,
      } ]
      : []),
  ]
  return {
    city_power,
    horde_power,
    troops,
    defender_stacks,
  }
}
