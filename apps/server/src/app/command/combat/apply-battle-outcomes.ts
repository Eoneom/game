import { Factory } from '#adapter/factory'
import { createBattleReports } from '#app/command/communication/report/create-battle'
import {
  BattleHauler,
  createCarriersReturnTrip,
  hostHaulCapacity,
  settleBattleWreckage,
  survivingCarriers,
} from '#app/command/wreckage/battle'
import {
  cancelCityExchangeOrders,
  emitExchangeBookUpdated
} from '#app/command/exchange/shared'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { combat_loot_ratio } from '#core/combat/constant/loot'
import { combatRoleFor } from '#core/combat/troop-combat'
import { BuildingCode } from '#core/building/constant/code'
import { BuildingService } from '#core/building/service'
import { BattleEntity } from '#core/combat/entity/battle'
import {
  BattleStack,
  isDefenseStack,
  isTroopStack,
  TroopBattleStack
} from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CityEntity } from '#core/city/entity'
import { DefenseCode } from '#core/defense/constant/code'
import { DefenseService } from '#core/defense/service'
import { FactionCode } from '#core/faction/constant/code'
import { militaryCredits } from '#core/ranking/military'
import { battleObjectiveDeltas } from '#core/objective/counter'
import {
  BattleRecordDelta,
  battleRecordDeltas,
  isAttackerWin
} from '#core/player/battle-record'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostType } from '#core/outpost/constant/type'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopEntity } from '#core/troop/entity'
import { TroopService } from '#core/troop/service'
import { FieldPostService } from '#core/troop/post/service'
import { Resource } from '#shared/resource'
import { id } from '#shared/identification'
import { RelicModifiers } from '#core/relic/modifiers'
import type { RelicCaptureResult } from '#app/port/relic'
import {
  hordeReportTag,
  recordHordeBattle,
} from '#app/command/world-event/horde'

export type BattleOutcomeFlags = {
  occupied: boolean
  destroyed_temp_outpost: boolean
  loot_applied: boolean
  attacker_retreated: boolean
}

function troopStacks(stacks: BattleStack[]): TroopBattleStack[] {
  return stacks.filter(isTroopStack)
}

/**
 * Troop survivors become troop rows again; defense survivors stay in their `defense` rows.
 * Reinforcement stacks go back to their owner (`stack.player_id`, slice 033), the others to `player_id`.
 */
function toEntities({
  stacks,
  player_id,
  cell_id,
}: {
  stacks: BattleStack[]
  player_id: string
  cell_id: string
}): TroopEntity[] {
  return troopStacks(stacks)
    .filter(s => s.count > 0)
    .map(s => TroopEntity.create({
      id: id(),
      player_id: s.player_id ?? player_id,
      cell_id,
      code: s.code,
      count: s.count,
      movement_id: null,
    }))
}

/**
 * Zero-count rows (`TroopService.init`) for every roster code `player_id` has no stack of among `troops` in the cell.
 * A captured city then holds the new owner's whole roster next to the surviving stacks, as a founded city does.
 */
function missingRosterRows({
  troops,
  player_id,
  cell_id,
  faction_code,
}: {
  troops: TroopEntity[]
  player_id: string
  cell_id: string
  faction_code: FactionCode
}): TroopEntity[] {
  const held = new Set(troops
    .filter(troop => troop.player_id === player_id && troop.cell_id === cell_id)
    .map(troop => troop.code))
  return TroopService.init({
    player_id,
    cell_id,
    faction_code,
  }).filter(troop => !held.has(troop.code))
}

const NO_SHELTER: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/**
 * Carriers take `floor(max(0, stock − sheltered) × ratio)` of each resource, plastic → mushroom → plasma → water
 * (slice 035), until their capacity runs out. Only city targets have a shelter (slice 028).
 * Capacity counts units, not transport weight, as for plasma.
 */
function lootFromStock(stock: ResourceStockEntity, capacity: number, sheltered: Resource = NO_SHELTER): {
  loot: Resource
  stock: ResourceStockEntity
} {
  let remaining = capacity
  const loot: Resource = { ...NO_SHELTER }
  const keys = [
    'plastic',
    'mushroom',
    'plasma',
    'water',
  ] as const
  const next = {
    plastic: stock.plastic,
    mushroom: stock.mushroom,
    plasma: stock.plasma,
    water: stock.water,
  }

  for (const key of keys) {
    const unsheltered = Math.max(0, next[key] - sheltered[key])
    const lootable = Math.floor(unsheltered * combat_loot_ratio[key])
    const transfer = Math.min(lootable, remaining)
    loot[key] = transfer
    next[key] -= transfer
    remaining -= transfer
  }

  return {
    loot,
    stock: ResourceStockEntity.create({
      id: stock.id,
      cell_id: stock.cell_id,
      plastic: next.plastic,
      mushroom: next.mushroom,
      plasma: next.plasma,
      water: next.water,
      last_plastic_gather: stock.last_plastic_gather,
      last_mushroom_gather: stock.last_mushroom_gather,
      last_plasma_gather: stock.last_plasma_gather,
      last_water_gather: stock.last_water_gather,
    }),
  }
}

/** What the target city's `underground_shelter` protects; outposts and field stacks have none. */
async function shelterCapacityOfTarget(battle: BattleEntity): Promise<Resource> {
  if (battle.target_kind !== BattleTargetKind.CITY || !battle.target_id) {
    return NO_SHELTER
  }
  const level = await Factory.getRepository().building.getLevel({
    city_id: battle.target_id,
    code: BuildingCode.UNDERGROUND_SHELTER,
  })
  const sheltered = BuildingService.getShelteredResources({ level })
  // Relic `loot_shelter_multiplier` of the target city (slice 050).
  const relic = RelicModifiers.lootShelter(await AppService.getRelicEffects({ player_id: battle.defender_player_id }), battle.target_id)
  return relic === 1
    ? sheltered
    : {
      plastic: Math.floor(sheltered.plastic * relic),
      mushroom: Math.floor(sheltered.mushroom * relic),
      plasma: Math.floor(sheltered.plasma * relic),
      water: Math.floor(sheltered.water * relic),
    }
}

/**
 * Credits `player.military_value` (slice 034) in the outcome transaction: the attacker with every defender loss,
 * the host and reinforcement owners with the attacker's losses split by raw attack. System players are skipped.
 */
export async function creditMilitaryValue({
  battle,
  attacker_wins,
  horde = false,
}: {
  battle: BattleEntity
  attacker_wins: boolean
  /** A horde win (slice 053) captures nothing: only the combat losses count. */
  horde?: boolean
}): Promise<void> {
  const repository = Factory.getRepository()
  const credits = militaryCredits({
    attacker_player_id: battle.attacker_player_id,
    defender_player_id: battle.defender_player_id,
    state_json: battle.state_json,
    // On an attacker win, whatever still stands on the defender side is destroyed with the capture.
    destroyed_defender_stacks: attacker_wins && !horde ? battle.state_json.defender_stacks : [],
  })
  if (credits.length === 0) {
    return
  }

  const players = await repository.player.listByIds(credits.map(credit => credit.player_id))
  const human_ids = new Set(players.filter(player => !player.system_controlled).map(player => player.id))
  for (const credit of credits) {
    if (human_ids.has(credit.player_id)) {
      await repository.player.addMilitaryValue(credit)
    }
  }
}

/**
 * Adds the battle to every participant's battle record (slice 054), system players included, in the outcome
 * transaction right after the military credit. The record is the single source of battle statistics (slice 052
 * reads it); wreckage changes no counter.
 */
export async function recordBattleStats({
  battle,
  attacker_wins,
  captured,
  loot,
  horde = false,
}: {
  battle: BattleEntity
  attacker_wins: boolean
  captured: boolean
  loot: Resource
  /** A horde win (slice 053) captures nothing: only the combat losses count. */
  horde?: boolean
}): Promise<BattleRecordDelta[]> {
  const deltas = battleRecordDeltas({
    battle,
    attacker_wins,
    captured,
    // On an attacker win, whatever still stands on the defender side is destroyed with the capture (as the credit);
    // a horde win (slice 053) captures nothing.
    destroyed_defender_stacks: attacker_wins && !horde ? battle.state_json.defender_stacks : [],
    loot,
  })
  await Factory.getRepository().player_battle_record.applyDeltas(deltas)
  return deltas
}

/** One `ObjectiveRecorder.notify` per participant with its battle record deltas (system players are skipped there). */
export async function notifyBattleObjectives(deltas: BattleRecordDelta[]): Promise<void> {
  const recorder = Factory.getObjectiveRecorder()
  for (const delta of deltas) {
    await recorder.notify({
      player_id: delta.player_id,
      deltas: battleObjectiveDeltas(delta),
    })
  }
}

/**
 * Who hauls the wreckage (slice 048): the attacker on `attacker_wins` (into the captured location, or home with its
 * carriers), the host when it wins while holding a city or outpost. A draw, or a host holding a field stack, hauls
 * nothing.
 */
async function resolveHauler({
  battle,
  winner,
  attacker_wins,
  captures_location,
  target_outpost_player_id,
  attacker_free_capacity,
  cell_id,
}: {
  battle: BattleEntity
  winner: BattleWinner
  attacker_wins: boolean
  captures_location: boolean
  target_outpost_player_id: string | null
  attacker_free_capacity: number
  cell_id: string
}): Promise<BattleHauler | null> {
  if (attacker_wins) {
    if (attacker_free_capacity <= 0) {
      return null
    }
    if (!captures_location) {
      return {
        side: 'attacker',
        player_id: battle.attacker_player_id,
        free_capacity: attacker_free_capacity,
        delivery: { kind: 'return_trip' },
      }
    }
    return {
      side: 'attacker',
      player_id: battle.attacker_player_id,
      free_capacity: attacker_free_capacity,
      delivery: {
        kind: 'location',
        cell_id,
        warehouses_capacity: await locationWarehouses({
          battle,
          owner_player_id: battle.attacker_player_id,
        }),
      },
    }
  }

  const holds_location = battle.target_kind === BattleTargetKind.CITY
    || (battle.target_kind === BattleTargetKind.OUTPOST && target_outpost_player_id !== null)
  if (winner !== BattleWinner.DEFENDER || !holds_location || !battle.target_id) {
    return null
  }
  const free_capacity = await hostHaulCapacity({ battle })
  if (free_capacity <= 0) {
    return null
  }
  return {
    side: 'defender',
    player_id: battle.defender_player_id,
    free_capacity,
    delivery: {
      kind: 'location',
      cell_id,
      warehouses_capacity: await locationWarehouses({
        battle,
        owner_player_id: battle.defender_player_id,
      }),
    },
  }
}

/** Warehouse capacity of the battle's city, or of an outpost owned by `owner_player_id`. */
async function locationWarehouses({
  battle,
  owner_player_id,
}: {
  battle: BattleEntity
  owner_player_id: string
}) {
  return battle.target_kind === BattleTargetKind.CITY && battle.target_id
    ? AppService.getCityWarehousesCapacity({ city_id: battle.target_id })
    : AppService.getOutpostWarehousesCapacity({ player_id: owner_player_id })
}

export type ApplyBattleOutcomesResult = {
  attacker_player_id: string
  defender_player_id: string
  attacker_report_id: string
  defender_report_id: string
  /** One `reinforcement` perspective report per reinforcement owner (slice 033). */
  reinforcement_reports: { player_id: string; report_id: string }[]
  /** What the battle added to each participant's battle record (slice 054). */
  battle_record_deltas: BattleRecordDelta[]
}

export async function applyBattleOutcomes({
  battle_id,
  winner,
  finished_at,
}: {
  battle_id: string
  winner: BattleWinner
  finished_at: number
}): Promise<ApplyBattleOutcomesResult> {
  return runCommand('combat:apply-outcomes', async () => {
    const repository = Factory.getRepository()
    const battle = await repository.battle.getById(battle_id)
    const movement = await repository.movement.getById(battle.movement_id)
    const origin_cell = await repository.cell.getCell({ coordinates: movement.origin })
    const destination_cell = await repository.cell.getCell({ coordinates: movement.destination })

    // Horde battle of a world event (slice 053): never captures, survivors and loot vanish, no haul, no Harrow report.
    const horde_event_id = battle.world_event_id || movement.world_event_id || null
    const horde = horde_event_id !== null

    const outcome: BattleOutcomeFlags = {
      occupied: false,
      destroyed_temp_outpost: false,
      loot_applied: false,
      attacker_retreated: false,
    }
    let loot: Resource = { ...NO_SHELTER }
    let sheltered: Resource = {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    }

    const troop_deletes: string[] = []
    const troop_updates: TroopEntity[] = []
    let stock_update: ResourceStockEntity | null = null

    // Every troop on the cell is rewritten from the battle state: survivors are re-created per owner
    // (host and reinforcements, slice 033); on an attacker win the reinforcements die with the garrison.
    const on_cell = await repository.troop.listAllInCell({ cell_id: destination_cell.id })
    for (const t of on_cell) {
      troop_deletes.push(t.id)
    }
    const movement_troops = await repository.troop.listByMovement({ movement_id: battle.movement_id })
    troop_deletes.push(...movement_troops.map(t => t.id))

    const attacker_stacks = battle.state_json.attacker_stacks
    const defender_stacks = battle.state_json.defender_stacks

    const attacker_wins = isAttackerWin({
      winner,
      attacker_stacks
    })
    const retreat_attackers =
      winner === BattleWinner.DEFENDER
      || (winner === BattleWinner.DRAW && attacker_stacks.some(s => s.count > 0))

    const target_outpost = battle.target_kind === BattleTargetKind.OUTPOST && battle.target_id
      ? await repository.outpost.getById(battle.target_id)
      : null
    // A city or permanent outpost changes hands with its whole stock: no loot is taken (slice 048).
    const captures_location = !horde && attacker_wins && (
      (battle.target_kind === BattleTargetKind.CITY && Boolean(battle.target_id))
      || (target_outpost !== null && target_outpost.type !== OutpostType.TEMPORARY)
    )
    let attacker_capacity = 0
    let relic_capture: RelicCaptureResult | null = null
    // Slice 068: goods a beaten post carried that nobody took (wreckage; water lost).
    let spilled_cargo: Resource = { ...NO_SHELTER }

    if (attacker_wins && horde) {
      // The defender's survivors stay; the horde's survivors vanish after taking the loot (credited to no one).
      troop_updates.push(...toEntities({
        stacks: defender_stacks,
        player_id: battle.defender_player_id,
        cell_id: destination_cell.id,
      }))
      const carts = troopStacks(attacker_stacks).filter(s => s.count > 0 && combatRoleFor(s.code) === CombatRole.CARRIER)
      const capacity = TroopService.getTotalTransportCapacity({ troops: carts })
      if (capacity > 0) {
        try {
          const stock = await repository.resource_stock.getByCellId({ cell_id: destination_cell.id })
          const city_sheltered = await shelterCapacityOfTarget(battle)
          sheltered = {
            plastic: Math.min(stock.plastic, city_sheltered.plastic),
            mushroom: Math.min(stock.mushroom, city_sheltered.mushroom),
            plasma: Math.min(stock.plasma, city_sheltered.plasma),
            water: Math.min(stock.water, city_sheltered.water),
          }
          const result = lootFromStock(stock, capacity, city_sheltered)
          if (result.loot.plastic + result.loot.mushroom + result.loot.plasma + result.loot.water > 0) {
            loot = result.loot
            stock_update = result.stock
            outcome.loot_applied = true
          }
        } catch {
          // no warehouse stock
        }
      }
    } else if (attacker_wins) {
      troop_updates.push(...toEntities({
        stacks: attacker_stacks,
        player_id: battle.attacker_player_id,
        cell_id: destination_cell.id,
      }))
      outcome.occupied = true

      const carriers = troopStacks(attacker_stacks).filter(s => s.count > 0 && combatRoleFor(s.code) === CombatRole.CARRIER)
      // Faction logistics bonus of the attacker's carriers (slice 039).
      const logistics = await AppService.getLogisticsModifier({ player_id: battle.attacker_player_id })
      attacker_capacity = TroopService.getTotalTransportCapacity({
        troops: carriers,
        carrier_capacity_multiplier: logistics.transport_capacity,
      })
      const capacity = attacker_capacity
      // Slice 068: a beaten post's cargo is not a stock: 100 % up to capacity, the rest is wreckage (water lost).
      const beaten_post = battle.target_kind === BattleTargetKind.FIELD
        ? await Factory.getFogPort().postAt({
          player_id: battle.defender_player_id,
          coordinates: destination_cell.coordinates,
        })
        : null
      if (beaten_post && FieldPostService.hasCargo(beaten_post.cargo)) {
        const looted = FieldPostService.lootCargo(beaten_post.cargo, capacity)
        loot = looted.loot
        spilled_cargo = looted.left
        outcome.loot_applied = loot.plastic + loot.mushroom + loot.plasma + loot.water > 0
      } else if (capacity > 0 && !captures_location) {
        // Loot travels home with the carriers after a field stack or temporary-outpost win (slice 048).
        try {
          const stock = await repository.resource_stock.getByCellId({ cell_id: destination_cell.id })
          const city_sheltered = await shelterCapacityOfTarget(battle)
          sheltered = {
            plastic: Math.min(stock.plastic, city_sheltered.plastic),
            mushroom: Math.min(stock.mushroom, city_sheltered.mushroom),
            plasma: Math.min(stock.plasma, city_sheltered.plasma),
            water: Math.min(stock.water, city_sheltered.water),
          }
          const result = lootFromStock(stock, capacity, city_sheltered)
          if (result.loot.plastic + result.loot.mushroom + result.loot.plasma + result.loot.water > 0) {
            loot = result.loot
            stock_update = result.stock
            outcome.loot_applied = true
          }
        } catch {
          // no warehouse stock
        }
      }

      if (battle.target_kind === BattleTargetKind.CITY && battle.target_id) {
        const city = await repository.city.get(battle.target_id)
        // Every remaining defense is destroyed, and the fortification batch and queue go with the old owner (slice 029).
        await Promise.all([
          repository.defense.deleteByCity({ city_id: city.id }),
          repository.defense_build_queue.deleteByCity({ city_id: city.id }),
          Factory.getJobQueue().cancelDefenseBuildProgress({ city_id: city.id }),
        ])
        await repository.city.updateOne(CityEntity.create({
          ...city,
          player_id: battle.attacker_player_id,
        }))
        // The city's territory goes with it, claim time unchanged (slice 065).
        await Factory.getTerritoryPort().onCaptured({
          kind: 'city',
          location_id: city.id,
          player_id: battle.attacker_player_id,
          cell: { coordinates: destination_cell.coordinates },
          at: finished_at,
        })
        // The waiting recruitment batches and the running one belonged to the previous owner.
        await Promise.all([
          repository.troop_recruit_queue.deleteByCity({ city_id: city.id }),
          Factory.getJobQueue().cancelTroopRecruitProgress({ city_id: city.id }),
        ])
        // The new owner holds the whole roster of its faction in the city, as at founding: recruitment reads the city's
        // own stack of the recruited code.
        const new_owner = await repository.player.get(battle.attacker_player_id)
        troop_updates.push(...missingRosterRows({
          troops: troop_updates,
          player_id: new_owner.id,
          cell_id: destination_cell.id,
          faction_code: new_owner.faction_code,
        }))
        // Relic theft roll (slice 050), after the transfer, independent of loot and haul (a capture takes no loot).
        relic_capture = await Factory.getRelicPort().captureCity({
          city_id: city.id,
          city_coordinates: destination_cell.coordinates,
          attacker_player_id: battle.attacker_player_id,
          defender_player_id: battle.defender_player_id,
          attacker_has_carrier: carriers.length > 0,
          at: finished_at,
        })
      }

      if (target_outpost) {
        const outpost = target_outpost
        if (outpost.type === OutpostType.TEMPORARY) {
          await repository.outpost.delete(outpost.id)
          outcome.destroyed_temp_outpost = true
        } else {
          await repository.outpost.updateOne(OutpostEntity.create({
            ...outpost,
            player_id: battle.attacker_player_id,
          }))
          await Factory.getTerritoryPort().onCaptured({
            kind: 'outpost',
            location_id: outpost.id,
            player_id: battle.attacker_player_id,
            cell: { coordinates: destination_cell.coordinates },
            at: finished_at,
          })
        }
      }
    } else if (retreat_attackers) {
      // Horde survivors vanish instead of retreating (slice 053).
      if (!horde) {
        troop_updates.push(...toEntities({
          stacks: attacker_stacks,
          player_id: battle.attacker_player_id,
          cell_id: origin_cell.id,
        }))
      }
      outcome.attacker_retreated = true
      troop_updates.push(...toEntities({
        stacks: defender_stacks,
        player_id: battle.defender_player_id,
        cell_id: destination_cell.id,
      }))
    } else {
      troop_updates.push(...toEntities({
        stacks: defender_stacks,
        player_id: battle.defender_player_id,
        cell_id: destination_cell.id,
      }))
    }

    const regrown_defenses: { code: DefenseCode; count: number }[] = []
    if ((!attacker_wins || horde) && battle.target_kind === BattleTargetKind.CITY && battle.target_id) {
      // Defender win or draw: surviving defenses stay, lost units are removed (units built meanwhile are kept).
      // Mycelium walls grow back: only the destroyed units that do not regrow are removed (slice 036).
      const city_id = battle.target_id
      const defender_held = winner === BattleWinner.DEFENDER || winner === BattleWinner.DRAW
      const defense_losses = battle.state_json.cumulative_defender_losses.filter(isDefenseStack)
      await Promise.all(defense_losses.map(line => {
        const regrown = DefenseService.getRegrowth({
          code: line.code,
          destroyed: line.count,
          defender_held,
        })
        if (regrown > 0) {
          regrown_defenses.push({
            code: line.code,
            count: regrown,
          })
        }
        return repository.defense.removeCount({
          city_id,
          code: line.code,
          count: line.count - regrown,
        })
      }))
      // Slice 056: losses remembered for « Réparation », a Gardien's Atelier de réparation restores its share.
      if (!horde) {
        const lost: Partial<Record<DefenseCode, number>> = {}
        for (const line of defense_losses) {
          lost[line.code] = (lost[line.code] ?? 0) + line.count
        }
        await Factory.getGuildPort().onDefensesLost({
          player_id: battle.defender_player_id,
          city_id,
          lost,
          at: finished_at,
        })
      }
    }

    const finished_battle = battle.finish({
      winner,
      state_json: battle.state_json,
      finished_at,
    })

    // Battle wreckage (slice 048): the winner hauls with the capacity left after loot; the rest stays on the cell.
    // A horde hauls nothing and the host's haul still applies when it holds (slice 053).
    const hauler = horde && attacker_wins ? null : await resolveHauler({
      battle,
      winner,
      attacker_wins,
      captures_location,
      target_outpost_player_id: target_outpost?.player_id ?? null,
      attacker_free_capacity: attacker_capacity - (loot.plastic + loot.mushroom + loot.plasma + loot.water),
      cell_id: destination_cell.id,
    })
    const wreckage = await settleBattleWreckage({
      battle,
      attacker_wins,
      regrown_defenses,
      hauler,
      cell_id: destination_cell.id,
      finished_at,
      spilled_cargo: {
        plastic: spilled_cargo.plastic,
        mushroom: spilled_cargo.mushroom,
        plasma: spilled_cargo.plasma,
      },
    })

    // Field stack or temporary-outpost win with something to carry: every surviving carrier rides home with
    // loot + haul, the combat troops stay on the cell.
    const trip_carriers = attacker_wins && !captures_location && !horde ? survivingCarriers(attacker_stacks) : []
    const trip_cargo: Resource = {
      plastic: loot.plastic + wreckage.hauled.plastic,
      mushroom: loot.mushroom + wreckage.hauled.mushroom,
      plasma: loot.plasma + wreckage.hauled.plasma,
      water: loot.water,
    }
    const has_trip = trip_carriers.length > 0
      && trip_cargo.plastic + trip_cargo.mushroom + trip_cargo.plasma + trip_cargo.water > 0
    if (has_trip) {
      const carrier_codes = new Set(trip_carriers.map(carrier => carrier.code))
      for (let index = troop_updates.length - 1; index >= 0; index--) {
        const troop = troop_updates[index]
        if (troop.player_id === battle.attacker_player_id && carrier_codes.has(troop.code)) {
          troop_updates.splice(index, 1)
        }
      }
    }

    await repository.battle.update(finished_battle)
    await repository.movement.delete(battle.movement_id)
    await creditMilitaryValue({
      battle: finished_battle,
      attacker_wins,
      horde,
    })
    const battle_record_deltas = await recordBattleStats({
      battle: finished_battle,
      attacker_wins,
      captured: !horde && attacker_wins && battle.target_kind === BattleTargetKind.CITY && Boolean(battle.target_id),
      // The horde's loot belongs to no one (slice 053).
      loot: horde ? { ...NO_SHELTER } : loot,
      horde,
    })
    // Slice 052: battle counts live in the record; the recorder only asks for an evaluation after the commit.
    await notifyBattleObjectives(battle_record_deltas)
    // « Raid commandé » (slice 056): a victorious attack on the job's target city.
    if (!horde) {
      await Factory.getGuildPort().onAttackFinished({
        player_id: battle.attacker_player_id,
        target_city_id: battle.target_kind === BattleTargetKind.CITY ? battle.target_id : null,
        winner: attacker_wins ? BattleWinner.ATTACKER : winner,
        at: finished_at,
      })
    }
    if (horde && horde_event_id) {
      await recordHordeBattle({
        world_event_id: horde_event_id,
        battle: finished_battle,
        attacker_wins,
      })
    }

    const promises: Promise<unknown>[] = [
      ...troop_deletes.map(tid => repository.troop.delete(tid)),
      ...troop_updates.map(t => repository.troop.updateOne(t, { upsert: true })),
    ]
    if (stock_update) {
      promises.push(repository.resource_stock.updateOne(stock_update))
    }
    await Promise.all(promises)

    // Slice 061: carriers lost at a route origin leave their routes; a captured settlement takes its routes along.
    await Factory.getResourceRoutePort().onSettlementBattle({
      cell_id: destination_cell.id,
      defender_player_id: battle.defender_player_id,
      captured: !captures_location || !battle.target_id
        ? null
        : {
          kind: battle.target_kind === BattleTargetKind.CITY ? 'city' : 'outpost',
          id: battle.target_id,
        },
      at: finished_at,
    })

    // Slice 060: a capture cancels the settlement's terraforming run; a battle an outpost did not win pauses its work.
    if (battle.target_id && (battle.target_kind === BattleTargetKind.CITY || battle.target_kind === BattleTargetKind.OUTPOST)) {
      await Factory.getTerraformPort().onSettlementBattle({
        target: {
          kind: battle.target_kind === BattleTargetKind.CITY ? 'city' : 'outpost',
          id: battle.target_id,
        },
        defender_player_id: battle.defender_player_id,
        captured: captures_location,
        defender_held: winner === BattleWinner.DEFENDER,
        at: finished_at,
      })
    }

    // Slice 064: the defender maps the attacker's origin, a capture moves vision and discs, a wiped post ends.
    await Factory.getFogPort().onBattleFinished({
      attacker_player_id: battle.attacker_player_id,
      defender_player_id: battle.defender_player_id,
      origin: movement.origin,
      destination: destination_cell.coordinates,
      destination_cell_id: destination_cell.id,
      target_kind: battle.target_kind,
      captured: captures_location && battle.target_id
        ? (battle.target_kind === BattleTargetKind.CITY ? 'city' : 'outpost')
        : null,
      destroyed_outpost: outcome.destroyed_temp_outpost,
      at: finished_at,
    })

    const return_movement_id = has_trip
      ? await createCarriersReturnTrip({
        attack_movement: movement,
        player_id: battle.attacker_player_id,
        carriers: trip_carriers,
        resources: trip_cargo,
        start_at: finished_at,
      })
      : null

    // Slice 068 §4.2: occupation survivors on a field cell become a halt post; an attack from a post retreats into it.
    if (!horde && outcome.occupied && !captures_location) {
      await Factory.getFieldPort().settleFieldStack({
        player_id: battle.attacker_player_id,
        coordinates: destination_cell.coordinates,
        at: finished_at,
      })
    }
    if (!horde && outcome.attacker_retreated) {
      await Factory.getFieldPort().settleFieldStack({
        player_id: battle.attacker_player_id,
        coordinates: movement.origin,
        at: finished_at,
      })
    }

    if (captures_location && battle.target_kind === BattleTargetKind.CITY && battle.target_id) {
      // After the loot write: the cancelled orders' escrow goes to the captured city's stock, now the new owner's (slice 035).
      const markets = await cancelCityExchangeOrders({
        city_id: battle.target_id,
        closed_at: finished_at,
      })
      emitExchangeBookUpdated(markets)
    }

    const {
      attacker_report_id,
      defender_report_id,
      reinforcement_reports,
    } = await createBattleReports({
      battle: finished_battle,
      movement,
      outcome,
      loot,
      sheltered,
      regrown_defenses,
      wreckage: {
        ...wreckage,
        return_movement_id,
      },
      relics: relic_capture?.entries ?? [],
      horde: horde && horde_event_id ? await hordeReportTag(horde_event_id, finished_at) : undefined,
      finished_at,
    })
    if (relic_capture && relic_capture.entries.length > 0) {
      await Factory.getRelicPort().writeCaptureReports({
        capture: relic_capture,
        attacker_report_id,
        defender_report_id,
        at: finished_at,
      })
    }

    return {
      attacker_player_id: battle.attacker_player_id,
      defender_player_id: battle.defender_player_id,
      attacker_report_id,
      defender_report_id,
      reinforcement_reports,
      battle_record_deltas,
    }
  })
}
