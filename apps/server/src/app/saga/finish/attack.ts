import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import {
  resolveAttackTarget,
  stacksToBattleStacks,
} from '#app/command/troop/movement/attack-target'
import { BattleEntity } from '#core/combat/entity/battle'
import {
  BattleStack,
  BattleStateJson,
  CombatModifiers,
} from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import {
  CombatStrategy,
  resolveDefaultCombatStrategy,
} from '#core/combat/value/combat-strategy'
import { FactionService } from '#core/faction/service'
import { RelicModifiers } from '#core/relic/modifiers'
import { TroopEntity } from '#core/troop/entity'
import { TroopError } from '#core/troop/error'
import { TERRAIN_DEFENSE_MULTIPLIER } from '#core/world/constant/terrain'
import { id } from '#shared/identification'
import { liberateOccupiedPlace } from '#app/command/occupation/liberate'
import { occupationGarrison } from '#app/command/occupation/shared'

/** The city an attack left from, when it is one (relic `attacking_from_city` effects, slice 050). */
const originCity = async (origin: { x: number, y: number }) => {
  try {
    const repository = Factory.getRepository()
    const cell = await repository.cell.getCell({ coordinates: origin })
    return await repository.city.searchByCell({ cell_id: cell.id })
  } catch {
    return null
  }
}

export const sagaFinishAttack = async ({
  player_id,
  movement_id,
  arrived_at,
}: {
  player_id: string
  movement_id: string
  arrived_at: number
}): Promise<void> => {
  const repository = Factory.getRepository()
  const job_queue = Factory.getJobQueue()

  const movement = await repository.movement.getById(movement_id)
  if (!movement.isOwnedBy(player_id)) {
    throw new Error(TroopError.MOVEMENT_NOT_OWNER)
  }

  const attacker = await repository.player.get(player_id)
  const target = await resolveAttackTarget({
    attacker_player_id: player_id,
    attacker_faction_code: attacker.faction_code,
    destination: movement.destination,
    horde: Boolean(movement.world_event_id),
  })

  // Slice 070 §5.4: a liberation is fought at once as a revolt, the arriving army on the insurgents' side.
  if (target.occupation?.role === 'liberation') {
    await liberateOccupiedPlace({
      movement_id,
      occupation_id: target.occupation.id,
      at: arrived_at,
    })
    return
  }

  const movement_troops = await repository.troop.listByMovement({ movement_id })
  const attacker_stacks = stacksToBattleStacks(movement_troops)

  const cell_troops = await repository.troop.listAllInCell({ cell_id: target.destination_cell_id })
  // Slice 070 §5.4: a third faction fights the occupation garrison alone (occupier and allies; no militia, defenses or
  // fortification).
  const garrison = target.occupation ? await occupationGarrison(target.occupation.id) : null
  const defender_troops = garrison ? garrison.occupier_rows : cell_troops.filter(
    troop =>
      troop.player_id === target.defender_player_id
      && troop.count > 0
      && troop.movement_id === null
  )
  const defender_stacks: BattleStack[] = stacksToBattleStacks(defender_troops)

  let defender_strategy = CombatStrategy.BALANCED
  let defender_owner_modifiers: Record<string, CombatModifiers> | undefined = undefined
  let garrison_bonus = 1
  let militia_start: number | undefined = undefined
  if (garrison) {
    defender_strategy = garrison.combat_strategy
    defender_stacks.push(...garrison.ally_stacks)
    defender_owner_modifiers = garrison.owner_modifiers
  } else if (target.target_kind === BattleTargetKind.CITY && target.target_id) {
    const city = await repository.city.get(target.target_id)
    // The host's garrison default applies to every defender stack, reinforcements included (slice 033).
    defender_strategy = resolveDefaultCombatStrategy(city.default_combat_strategy)
    const reinforcements = await snapshotReinforcements({
      cell_troops,
      host_player_id: target.defender_player_id,
      attacker_player_id: player_id,
    })
    defender_stacks.push(...reinforcements.stacks)
    defender_owner_modifiers = reinforcements.owner_modifiers
    // Garrison (slice 037): the owner's own combat stacks in their own city; reinforcements never get it.
    garrison_bonus = FactionService.getGarrisonLifeMultiplier(target.defender_faction_code)
    // City defenses join the defender side (slice 029).
    const defenses = await repository.defense.listByCity({ city_id: city.id })
    defender_stacks.push(...defenses
      .filter(defense => defense.count > 0)
      .map(defense => ({
        kind: 'defense' as const,
        code: defense.code,
        count: defense.count,
      })))
  } else if (target.target_kind === BattleTargetKind.OUTPOST && target.target_id) {
    const outpost = await repository.outpost.getById(target.target_id)
    defender_strategy = resolveDefaultCombatStrategy(outpost.default_combat_strategy)
  }
  // The militia of a city or a permanent outpost (slice 070 §1.2) fights in every defense of the place.
  if (!garrison && target.settlement && target.target_id) {
    militia_start = await Factory.getOccupationPort().militiaFor({
      kind: target.target_kind === BattleTargetKind.CITY ? 'city' : 'outpost',
      id: target.target_id,
    }, arrived_at)
    if (militia_start > 0) {
      defender_stacks.push({
        kind: 'militia',
        count: militia_start,
      })
    }
  }

  const attacker_strategy = movement.combat_strategy ?? CombatStrategy.BALANCED
  // The defender fights on the ground of the battle cell (slice 055 §7).
  const battle_cell = await repository.cell.getCell({ coordinates: movement.destination })
  const terrain_multiplier = TERRAIN_DEFENSE_MULTIPLIER[battle_cell.terrain] ?? 1

  const [
    attacker_arsenal,
    defender_combat_modifiers,
    defender_fortification,
    attacker_relics,
    defender_relics,
    origin_city,
  ] = await Promise.all([
    AppService.getCombatModifiers({ player_id }),
    AppService.getCombatModifiers({ player_id: target.defender_player_id }),
    garrison ? Promise.resolve(1) : AppService.getFortificationMultiplier({ player_id: target.defender_player_id }),
    AppService.getRelicEffects({ player_id }),
    AppService.getRelicEffects({ player_id: target.defender_player_id }),
    originCity(movement.origin),
  ])
  // Relic combat multipliers (slice 050) stack with the Arsenal: the attack's origin city, the defended city.
  const attacker_relic = RelicModifiers.attackerCombat(attacker_relics, origin_city?.player_id === player_id ? origin_city.id : null)
  const defended_city_id = target.target_kind === BattleTargetKind.CITY && !garrison ? target.target_id : null
  const defender_relic = RelicModifiers.defenderCombat(defender_relics, defended_city_id)
  const defense_life = defended_city_id ? RelicModifiers.defenseLife(defender_relics, defended_city_id) : 1
  const attacker_modifiers: CombatModifiers = {
    ...attacker_arsenal,
    attack: attacker_arsenal.attack * attacker_relic.attack,
    life: attacker_arsenal.life * attacker_relic.life,
  }
  const defender_modifiers: CombatModifiers = {
    ...defender_combat_modifiers,
    attack: defender_combat_modifiers.attack * defender_relic.attack,
    life: defender_combat_modifiers.life * defender_relic.life,
    fortification: defender_fortification,
    ...(garrison_bonus !== 1 ? { garrison: garrison_bonus } : {}),
    ...(defense_life !== 1 ? { defense_life } : {}),
    ...(terrain_multiplier !== 1 ? { terrain: terrain_multiplier } : {}),
  }

  const state_json: BattleStateJson = {
    attacker_stacks,
    defender_stacks,
    attacker_origin: movement.origin,
    cumulative_attacker_losses: [],
    cumulative_defender_losses: [],
    attacker_modifiers,
    defender_modifiers,
    ...(defender_owner_modifiers ? { defender_owner_modifiers } : {}),
    terrain: battle_cell.terrain,
    ...(garrison ? { occupation_id: target.occupation?.id } : {}),
    ...(militia_start ? { militia_start } : {}),
  }

  const battle = BattleEntity.create({
    id: id(),
    movement_id,
    attacker_player_id: player_id,
    defender_player_id: target.defender_player_id,
    cell_id: target.destination_cell_id,
    target_kind: target.target_kind,
    target_id: target.target_id,
    attacker_strategy,
    defender_strategy,
    current_round: 0,
    status: 'in_progress',
    winner: null,
    state_json,
    round_summaries: [],
    started_at: arrived_at,
    finished_at: null,
    // Horde battle of a world event (slice 053).
    world_event_id: movement.world_event_id,
  })

  await repository.battle.create(battle)

  await job_queue.scheduleCombatRoundAdvance({
    battle_id: battle.id,
    round: 1,
    execute_at: arrived_at,
  })
}

/**
 * Reinforcement stacks on the attacked city cell (slice 033): stationed troops of the host's current
 * alliance members, one stack per owner and code, carrying the owner's `player_id`, with each owner's
 * Arsenal modifiers. `undefined` modifiers when the city holds no reinforcement (unchanged snapshot).
 */
async function snapshotReinforcements({
  cell_troops,
  host_player_id,
  attacker_player_id,
}: {
  cell_troops: TroopEntity[]
  host_player_id: string
  attacker_player_id: string
}): Promise<{ stacks: BattleStack[]; owner_modifiers: Record<string, CombatModifiers> | undefined }> {
  const isForeignStationed = (troop: TroopEntity): boolean => troop.player_id !== host_player_id
    && troop.player_id !== attacker_player_id
    && troop.count > 0
    && troop.movement_id === null
  const foreign = cell_troops.filter(isForeignStationed)
  if (foreign.length === 0) {
    return {
      stacks: [],
      owner_modifiers: undefined,
    }
  }

  const repository = Factory.getRepository()
  const host_membership = await repository.alliance.findMembership(host_player_id)
  if (!host_membership) {
    return {
      stacks: [],
      owner_modifiers: undefined,
    }
  }
  const member_ids = new Set((await repository.alliance.listMembers(host_membership.alliance_id)).map(member => member.player_id))
  const allied = foreign.filter(troop => member_ids.has(troop.player_id))
  if (allied.length === 0) {
    return {
      stacks: [],
      owner_modifiers: undefined,
    }
  }

  const owner_ids = [ ...new Set(allied.map(troop => troop.player_id)) ]
  const stacks: BattleStack[] = owner_ids.flatMap(owner_id => {
    const owned = allied.filter(troop => troop.player_id === owner_id)
    return stacksToBattleStacks(owned).map(stack => ({
      ...stack,
      player_id: owner_id,
    }))
  })
  // Each reinforcement owner's Arsenal, with their own `always` relic combat multipliers (slice 050).
  const modifiers = await Promise.all(owner_ids.map(async owner_id => {
    const [
      arsenal,
      relics,
    ] = await Promise.all([
      AppService.getCombatModifiers({ player_id: owner_id }),
      AppService.getRelicEffects({ player_id: owner_id }),
    ])
    const always = RelicModifiers.alwaysCombat(relics)
    return {
      ...arsenal,
      attack: arsenal.attack * always.attack,
      life: arsenal.life * always.life,
    }
  }))

  return {
    stacks,
    owner_modifiers: Object.fromEntries(owner_ids.map((owner_id, index) => [
      owner_id,
      modifiers[index]
    ])),
  }
}
