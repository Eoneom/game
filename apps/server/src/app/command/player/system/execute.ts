import { Factory } from '#app/factory'
import { upgradeBuilding } from '#app/command/building/upgrade'
import { citySettle } from '#app/command/city/settle'
import { buildDefense } from '#app/command/defense/build'
import { cancelExchangeOrder } from '#app/command/exchange/cancel'
import { placeExchangeOrder } from '#app/command/exchange/place'
import { abandonOutpost } from '#app/command/outpost/abandon'
import { outpostSetPermanent } from '#app/command/outpost/set-permanent'
import { researchTechnology } from '#app/command/technology/research'
import { recruitTroop } from '#app/command/troop/recruit'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { redirectTroopMovement } from '#app/command/troop/movement/control'
import { returnFromPost } from '#app/command/troop/post/actions'
import { disbandTroops } from '#app/command/troop/disband'
import {
  haulTribute,
  launchRevolt,
  setOccupationPolicy,
  withdrawOccupation,
} from '#app/command/occupation/actions'
import {
  nextSystemCityNameForPrefix,
  SYSTEM_CITY_NAME_PREFIX,
  SYSTEM_EMPIRE_BOOTSTRAP_ORDER,
} from '#core/player/constant/system'
import type { AiStep } from '#core/player/system/goal/type'
import { MovementAction } from '#core/troop/constant/movement-action'

type SystemStepPayload = Record<string, unknown>

/**
 * Runs one planned step through the same command as a human player (slice 058 step executors). Domain errors are
 * thrown back to the tick, which records them as skipped attempts.
 */
export async function executeSystemStep({
  player_id,
  step,
}: {
  player_id: string
  step: AiStep
}): Promise<SystemStepPayload> {
  switch (step.kind) {
  case 'upgrade':
    await upgradeBuilding({
      player_id,
      city_id: step.city_id,
      building_code: step.building,
    })
    return {
      city_id: step.city_id,
      building_code: step.building,
      building_level: step.level,
    }
  case 'research':
    await researchTechnology({
      player_id,
      city_id: step.city_id,
      technology_code: step.technology,
    })
    return {
      city_id: step.city_id,
      technology_code: step.technology,
      technology_level: step.level,
    }
  case 'recruit':
    await recruitTroop({
      player_id,
      city_id: step.city_id,
      troop_code: step.troop,
      count: step.count,
    })
    return {
      city_id: step.city_id,
      troop_code: step.troop,
      count: step.count,
    }
  case 'defense':
    await buildDefense({
      player_id,
      city_id: step.city_id,
      defense_code: step.defense,
      count: step.count,
    })
    return {
      city_id: step.city_id,
      defense_code: step.defense,
      count: step.count,
    }
  case 'make_permanent':
    await outpostSetPermanent({
      player_id,
      outpost_id: step.outpost_id,
    })
    return { outpost_id: step.outpost_id }
  case 'settle': {
    const repository = Factory.getRepository()
    const [
      cities,
      player,
    ] = await Promise.all([
      repository.city.list({ player_id }),
      repository.player.get(player_id),
    ])
    // Each empire keeps its own prefix (Core II, Cinder II…).
    const prefix = SYSTEM_EMPIRE_BOOTSTRAP_ORDER.find(config => config.player_name === player.name)?.city_name_prefix ?? SYSTEM_CITY_NAME_PREFIX
    const city_name = nextSystemCityNameForPrefix(prefix, cities.map(city => city.name))
    const { city_id } = await citySettle({
      player_id,
      outpost_id: step.outpost_id,
      city_name,
    })
    return {
      outpost_id: step.outpost_id,
      city_id,
      city_name,
    }
  }
  case 'abandon': {
    const result = await abandonOutpost({
      player_id,
      outpost_id: step.outpost_id,
    })
    return {
      ...result,
      reason: step.reason,
    }
  }
  case 'order': {
    const result = await placeExchangeOrder({
      player_id,
      city_id: step.city_id,
      side: step.side,
      resource: step.resource,
      lots: step.lots,
      price: step.price,
    })
    return {
      ...result,
      city_id: step.city_id,
      side: step.side,
      resource: step.resource,
      lots: step.lots,
      price: step.price,
    }
  }
  case 'cancel_order':
    await cancelExchangeOrder({
      player_id,
      order_id: step.order_id,
    })
    return { order_id: step.order_id }
  // Slice 068 §12.1: the same commands as a human, with the same gates.
  case 'intercept': {
    const {
      movement_id,
      meeting,
    } = await createTroopMovement({
      player_id,
      action: MovementAction.INTERCEPT,
      origin: step.origin,
      target_movement_id: step.target_movement_id,
      move_troops: step.troops,
      combat_strategy: step.strategy,
    })
    return {
      movement_id,
      action: MovementAction.INTERCEPT,
      origin: step.origin,
      destination: meeting?.coordinates ?? null,
      target_movement_id: step.target_movement_id,
      move_troops: step.troops,
    }
  }
  case 'ambush': {
    const { movement_id } = await createTroopMovement({
      player_id,
      action: MovementAction.AMBUSH,
      origin: step.origin,
      destination: step.destination,
      move_troops: step.troops,
      combat_strategy: step.strategy,
    })
    return {
      movement_id,
      action: MovementAction.AMBUSH,
      origin: step.origin,
      destination: step.destination,
      move_troops: step.troops,
    }
  }
  case 'redirect': {
    const result = await redirectTroopMovement({
      player_id,
      movement_id: step.movement_id,
      destination: step.destination,
      action: MovementAction.BASE,
    })
    return {
      movement_id: result.movement_id,
      destination: step.destination,
      arrive_at: result.arrive_at,
    }
  }
  case 'occupation_policy':
    await setOccupationPolicy({
      player_id,
      occupation_id: step.occupation_id,
      policy: step.policy,
    })
    return {
      occupation_id: step.occupation_id,
      policy: step.policy,
    }
  case 'occupation_haul': {
    const { movement_id } = await haulTribute({
      player_id,
      occupation_id: step.occupation_id,
      troops: step.troops,
      destination: step.destination,
    })
    return {
      occupation_id: step.occupation_id,
      movement_id,
    }
  }
  case 'occupation_withdraw':
    await withdrawOccupation({
      player_id,
      occupation_id: step.occupation_id,
    })
    return { occupation_id: step.occupation_id }
  case 'revolt': {
    const result = await launchRevolt({
      player_id,
      occupation_id: step.occupation_id,
      combat_strategy: step.strategy,
    })
    return {
      occupation_id: step.occupation_id,
      ...result,
    }
  }
  case 'disband': {
    const { disbanded } = await disbandTroops({
      player_id,
      location: {
        kind: 'city',
        id: step.city_id,
      },
      code: step.troop,
      count: step.count,
    })
    return {
      city_id: step.city_id,
      troop_code: step.troop,
      count: disbanded,
    }
  }
  case 'post_return': {
    const { movement_id } = await returnFromPost({
      player_id,
      post_id: step.post_id,
    })
    return {
      post_id: step.post_id,
      movement_id,
    }
  }
  case 'explore':
  case 'base':
  case 'spy':
  case 'collect':
  case 'transport':
  case 'caravan':
  case 'attack': {
    const { movement_id } = await createTroopMovement({
      player_id,
      action: MOVEMENT_ACTION[step.kind],
      origin: step.origin,
      destination: step.destination,
      move_troops: step.troops,
      ...('resources' in step ? { resources: step.resources } : {}),
      ...(step.kind === 'attack' ? { combat_strategy: step.strategy } : {}),
      ...(step.kind === 'attack' && step.attack_mode ? { attack_mode: step.attack_mode } : {}),
    })
    return {
      movement_id,
      action: MOVEMENT_ACTION[step.kind],
      origin: step.origin,
      destination: step.destination,
      move_troops: step.troops,
      ...('resources' in step ? { resources: step.resources } : {}),
      ...(step.kind === 'base' ? { purpose: step.purpose } : {}),
    }
  }
  }
}

const MOVEMENT_ACTION = {
  explore: MovementAction.EXPLORE,
  base: MovementAction.BASE,
  spy: MovementAction.SPY,
  collect: MovementAction.COLLECT,
  transport: MovementAction.TRANSPORT,
  caravan: MovementAction.CARAVAN,
  attack: MovementAction.ATTACK,
} as const
