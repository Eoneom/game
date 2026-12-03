import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import {
  endOccupation,
  sendRowsHome,
} from '#app/command/occupation/end'
import { writeOccupationReports } from '#app/command/occupation/report'
import { fightRevolt } from '#app/command/occupation/revolt'
import {
  emitOccupationUpdated,
  loadPlace,
  occupationTroops,
  readOccupation,
  resistanceAt,
} from '#app/command/occupation/shared'
import { createTripHome } from '#app/command/troop/movement/shared'
import { nearestHome } from '#app/command/troop/post/shared'
import { runCommand } from '#command/run'
import {
  type CombatStrategy,
  isCombatStrategy,
} from '#core/combat/value/combat-strategy'
import { CombatError } from '#core/combat/error'
import {
  isOccupationPolicy,
  type OccupationPolicy,
} from '#core/occupation/constant'
import type { Occupation } from '#core/occupation/entity'
import { OccupationError } from '#core/occupation/error'
import {
  takeTribute,
  tributeTotal,
} from '#core/occupation/service'
import { OutpostType } from '#core/outpost/constant/type'
import { CombatRole } from '#core/troop/constant/combat-role'
import { troop_characteristics } from '#core/troop/constant/characteristic'
import { TroopError } from '#core/troop/error'
import { TroopService } from '#core/troop/service'
import type { TroopCount } from '#core/troop/type'
import type { TroopEntity } from '#core/troop/entity'
import type { Coordinates } from '#core/world/value/coordinates'
import { now } from '#shared/time'

async function openOccupationForUpdate(occupation_id: string): Promise<Occupation> {
  const occupation = await Factory.getRepository().occupation.findByIdForUpdate(occupation_id)
  if (!occupation || occupation.ended_at !== null) {
    throw new Error(OccupationError.NOT_FOUND)
  }
  return occupation
}

function assertOccupier(occupation: Occupation, player_id: string): void {
  if (occupation.occupier_player_id !== player_id) {
    throw new Error(OccupationError.NOT_OCCUPIER)
  }
}

/** The resistance settled at `at` before a change of what drives it (policy, garrison). */
async function settled(occupation: Occupation, at: number): Promise<Occupation> {
  const reading = await readOccupation(occupation, at)
  return {
    ...occupation,
    resistance: resistanceAt({
      occupation,
      growth_per_hour: reading.growth_per_hour,
      at,
    }),
    resistance_at: at,
  }
}

/** `POST /occupation/:id/policy` (§4.1): the occupier picks the tribute policy; it applies from the next tick. */
export async function setOccupationPolicy({
  player_id,
  occupation_id,
  policy,
}: {
  player_id: string
  occupation_id: string
  policy: OccupationPolicy
}): Promise<Occupation> {
  if (!isOccupationPolicy(policy)) {
    throw new Error(OccupationError.NOT_FOUND)
  }
  return runCommand('occupation:policy', async () => {
    const at = now()
    const occupation = await openOccupationForUpdate(occupation_id)
    assertOccupier(occupation, player_id)
    if (occupation.policy === policy) {
      return occupation
    }
    const saved: Occupation = {
      ...await settled(occupation, at),
      policy,
    }
    await Factory.getRepository().occupation.save(saved)
    const place = await loadPlace({
      kind: occupation.location_kind,
      id: occupation.location_id,
    })
    await writeOccupationReports({
      occupation: saved,
      name: place.name,
      player_ids: [
        occupation.owner_player_id,
        occupation.occupier_player_id,
      ],
      metadata: {
        event: 'policy',
        battle_id: null,
        end_reason: null,
        duration_ms: null,
        tribute_hauled: null,
        tribute_returned: null,
        policy,
        previous_policy: occupation.policy,
      },
      at,
    })
    emitOccupationUpdated({
      occupation: saved,
      name: place.name,
      resistance: saved.resistance,
      coverage: null,
      tribute: saved.tribute,
    })
    return saved
  })
}

/** `POST /occupation/:id/strategy`: the garrison's combat strategy (a revolt or a third-faction attack). */
export async function setOccupationStrategy({
  player_id,
  occupation_id,
  combat_strategy,
}: {
  player_id: string
  occupation_id: string
  combat_strategy: CombatStrategy
}): Promise<Occupation> {
  if (!isCombatStrategy(combat_strategy)) {
    throw new Error(CombatError.STRATEGY_REQUIRED)
  }
  return runCommand('occupation:strategy', async () => {
    const occupation = await openOccupationForUpdate(occupation_id)
    assertOccupier(occupation, player_id)
    const saved = {
      ...occupation,
      combat_strategy,
    }
    await Factory.getRepository().occupation.save(saved)
    return saved
  })
}

/** An own city or permanent outpost at `destination`, the only places a haul or a withdrawal may go. */
async function assertOwnHome(player_id: string, destination: Coordinates): Promise<void> {
  const repository = Factory.getRepository()
  const cell = await repository.cell.getCell({ coordinates: destination })
  const [
    city,
    outpost,
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id: cell.id }),
    repository.outpost.searchByCell({ cell_id: cell.id }),
  ])
  const own = city?.isOwnedBy(player_id) || (outpost?.isOwnedBy(player_id) && outpost.type === OutpostType.PERMANENT)
  if (!own) {
    throw new Error(OccupationError.INVALID_HAUL)
  }
}

const isCarrier = (code: TroopEntity['code']): boolean => troop_characteristics[code].combat_role === CombatRole.CARRIER

/** Detaches `troops` from the occupier's rows on the cell (new rows), or throws when the garrison lacks them. */
async function detach(rows: TroopEntity[], troops: TroopCount[]): Promise<TroopEntity[]> {
  const wanted = troops.filter(troop => troop.count > 0)
  if (!TroopService.haveEnoughTroops({
    origin_troops: rows,
    move_troops: wanted,
  })) {
    throw new Error(TroopError.NOT_ENOUGH_TROOPS)
  }
  const repository = Factory.getRepository()
  const {
    updated_origin_troops,
    split_troops,
  } = TroopService.splitTroops({
    origin_troops: rows,
    troops_to_split: wanted,
  })
  for (const row of updated_origin_troops) {
    if (row.count <= 0) {
      await repository.troop.delete(row.id)
    } else {
      await repository.troop.updateOne(row)
    }
  }
  for (const row of split_troops) {
    await repository.troop.create(row)
  }
  return split_troops
}

/**
 * `POST /occupation/:id/haul` (§4.2): carriers of the garrison leave for an own city or permanent outpost with as much
 * tribute as they hold (plastic, mushroom, plasma, water). The convoy is an ordinary return trip: 068 can intercept or
 * ambush it, and it delivers into the destination stock.
 */
export async function haulTribute({
  player_id,
  occupation_id,
  troops,
  destination,
}: {
  player_id: string
  occupation_id: string
  troops: TroopCount[]
  destination: Coordinates
}): Promise<{ movement_id: string, hauled: Occupation['tribute'] }> {
  return runCommand('occupation:haul', async () => {
    const at = now()
    const occupation = await openOccupationForUpdate(occupation_id)
    assertOccupier(occupation, player_id)
    const carriers = troops.filter(troop => troop.count > 0)
    if (carriers.length === 0 || carriers.some(troop => !isCarrier(troop.code))) {
      throw new Error(OccupationError.INVALID_HAUL)
    }
    await assertOwnHome(player_id, destination)
    const { garrison } = await occupationTroops(occupation)
    const own_rows = garrison.filter(row => row.player_id === player_id)
    const logistics = await AppService.getLogisticsModifier({ player_id })
    const capacity = TroopService.getTotalTransportCapacity({
      troops: carriers,
      carrier_capacity_multiplier: logistics.transport_capacity,
    })
    const {
      taken,
      left,
    } = takeTribute({
      tribute: occupation.tribute,
      capacity,
    })
    if (tributeTotal(taken) <= 0) {
      throw new Error(OccupationError.INVALID_HAUL)
    }
    const detached = await detach(own_rows, carriers)
    const { movement } = await createTripHome({
      player_id,
      from: occupation.coordinates,
      home: destination,
      troops: detached,
      start_at: at,
      resources: taken,
      schedule: 'always',
    })
    const saved: Occupation = {
      ...occupation,
      tribute: left,
      tribute_hauled: occupation.tribute_hauled + tributeTotal(taken),
    }
    await Factory.getRepository().occupation.save(saved)
    const place = await loadPlace({
      kind: occupation.location_kind,
      id: occupation.location_id,
    })
    emitOccupationUpdated({
      occupation: saved,
      name: place.name,
      resistance: saved.resistance,
      coverage: null,
      tribute: left,
    })
    return {
      movement_id: movement.id,
      hauled: taken,
    }
  })
}

/**
 * `POST /occupation/:id/withdraw` (§6 `withdrawn`): every garrison troop goes home, the occupier's carriers with as
 * much tribute as they hold; the rest of the tribute returns to the place, and the répit starts.
 */
export async function withdrawOccupation({
  player_id,
  occupation_id,
  destination,
}: {
  player_id: string
  occupation_id: string
  destination?: Coordinates | null
}): Promise<void> {
  await runCommand('occupation:withdraw', async () => {
    const at = now()
    const occupation = await openOccupationForUpdate(occupation_id)
    assertOccupier(occupation, player_id)
    if (destination) {
      await assertOwnHome(player_id, destination)
    }
    const { garrison } = await occupationTroops(occupation)
    const own_rows = garrison.filter(row => row.player_id === player_id)
    const logistics = await AppService.getLogisticsModifier({ player_id })
    const capacity = TroopService.getTotalTransportCapacity({
      troops: own_rows.filter(row => isCarrier(row.code)),
      carrier_capacity_multiplier: logistics.transport_capacity,
    })
    const home = destination ?? await nearestHome({
      player_id,
      from: occupation.coordinates,
    })
    const {
      taken,
      left,
    } = home
      ? takeTribute({
        tribute: occupation.tribute,
        capacity,
      })
      : {
        taken: {
          plastic: 0,
          mushroom: 0,
          plasma: 0,
          water: 0,
        },
        left: occupation.tribute,
      }
    await sendRowsHome({
      player_id,
      rows: own_rows,
      from: occupation.coordinates,
      home,
      resources: taken,
      at,
    })
    const allies = new Map<string, TroopEntity[]>()
    for (const row of garrison.filter(candidate => candidate.player_id !== player_id)) {
      allies.set(row.player_id, [
        ...(allies.get(row.player_id) ?? []),
        row,
      ])
    }
    for (const [
      ally_id,
      rows,
    ] of allies) {
      await sendRowsHome({
        player_id: ally_id,
        rows,
        from: occupation.coordinates,
        at,
      })
    }
    await endOccupation({
      occupation: {
        ...occupation,
        tribute: left,
        tribute_hauled: occupation.tribute_hauled + tributeTotal(taken),
      },
      reason: 'withdrawn',
      at,
      send_garrison_home: false,
    })
  })
}

/**
 * `POST /occupation/:id/revolt` (§5.3): the owner calls the population to arms, with a strategy, outside the 12 h
 * cooldown.
 */
export async function launchRevolt({
  player_id,
  occupation_id,
  combat_strategy,
}: {
  player_id: string
  occupation_id: string
  combat_strategy: CombatStrategy
}): Promise<{ battle_id: string, insurgents_won: boolean }> {
  if (!isCombatStrategy(combat_strategy)) {
    throw new Error(CombatError.STRATEGY_REQUIRED)
  }
  return runCommand('occupation:revolt', async () => {
    const at = now()
    const occupation = await openOccupationForUpdate(occupation_id)
    if (occupation.owner_player_id !== player_id) {
      throw new Error(OccupationError.NOT_OWNER)
    }
    if (occupation.revolt_cooldown_until !== null && occupation.revolt_cooldown_until > at) {
      throw new Error(OccupationError.REVOLT_COOLDOWN)
    }
    const outcome = await fightRevolt({
      occupation,
      strategy: combat_strategy,
      at,
    })
    return {
      battle_id: outcome.battle.id,
      insurgents_won: outcome.insurgents_won,
    }
  })
}
