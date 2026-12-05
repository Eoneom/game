import { Factory } from '#adapter/factory'
import {
  applyInstantEffects,
  INSTANT_EFFECT_KINDS,
  type InstantEffectSummary,
} from '#app/command/relic/apply-effects'
import { findPower } from '#app/command/relic/shared'
import {
  fireWorldPower,
  revealPower,
} from '#app/command/relic/world-trigger'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import { RelicError } from '#core/relic/error'
import { RelicService } from '#core/relic/service'
import type { RelicCopyRecord } from '#core/relic/type'
import { WORLD_SIZE } from '#core/world/constant/size'
import type { Coordinates } from '#core/world/value/coordinates'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

interface RelicActivationResult {
  copy: RelicCopyRecord
  power_id: string
  summary: InstantEffectSummary
  /** The power was hidden and is now known (« ??? » revealed by use). */
  revealed: boolean
  ends_at: number | null
}

const isValidTarget = (target: Coordinates | undefined): target is Coordinates => Boolean(target)
  && Number.isInteger(target?.x) && Number.isInteger(target?.y)
  && (target as Coordinates).x >= 1 && (target as Coordinates).x <= WORLD_SIZE
  && (target as Coordinates).y >= 1 && (target as Coordinates).y <= WORLD_SIZE

const fullCost = (cost: Partial<Resource> | undefined): Resource => ({
  plastic: cost?.plastic ?? 0,
  mushroom: cost?.mushroom ?? 0,
  plasma: cost?.plasma ?? 0,
  water: cost?.water ?? 0,
})

/**
 * « Activer » (slice 050 « Kinds »): an active power or an `on_activate` world power of an awake held copy, off
 * cooldown, with its cost taken from the holding city's stock and a valid cell for `cell` targets. Instant effects
 * apply at once, duration effects get a `relic_effect` row (hooks read live rows; job `relic.effect-end` only
 * notifies). A hidden power is revealed by use. Counts `relic_powers_used`.
 */
export async function activateRelicPower({
  player_id,
  copy_id,
  power_id,
  target,
  at,
}: {
  player_id: string
  copy_id: string
  power_id: string
  target?: Coordinates
  at: number
}): Promise<RelicActivationResult> {
  return runCommand('relic:activate', async () => {
    const repository = Factory.getRepository()
    const player = await repository.player.get(player_id)
    if (player.system_controlled) {
      throw new Error(RelicError.SYSTEM_PLAYER)
    }
    const copy = await repository.relic.getForUpdate(copy_id)
    if (!copy) {
      throw new Error(RelicError.NOT_FOUND)
    }
    if (copy.player_id !== player_id) {
      throw new Error(RelicError.NOT_HOLDER)
    }
    if (copy.state !== 'held' || !copy.city_id) {
      throw new Error(RelicError.NOT_HELD)
    }
    if (copy.dormant) {
      throw new Error(RelicError.DORMANT)
    }
    const power = findPower(copy.relic_code, power_id)
    const is_world = power?.kind === 'world' && power.world?.trigger === 'on_activate'
    if (!power || !(power.kind === 'active' || is_world)) {
      throw new Error(RelicError.POWER_NOT_ACTIVE)
    }
    if ((copy.cooldowns[power.id] ?? 0) > at) {
      throw new Error(RelicError.ON_COOLDOWN)
    }
    const wants_cell = power.active?.target === 'cell'
    if (wants_cell && !isValidTarget(target)) {
      throw new Error(RelicError.INVALID_TARGET)
    }
    const cell_target = wants_cell ? target as Coordinates : null

    const city_id = copy.city_id
    const city = await repository.city.get(city_id)
    const city_cell = await repository.cell.getById(city.cell_id)
    const cost = fullCost(power.active?.cost)
    if (cost.plastic + cost.mushroom + cost.plasma + cost.water > 0) {
      const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })
      AppService.assertCityResourceStockContext({
        city,
        city_cell,
        stock,
        player_id,
      })
      await repository.resource_stock.updateOne(stock.purchase({ resource: cost }))
    }

    const cooldown_s = is_world ? power.world?.cooldown_s ?? 0 : power.active?.cooldown_s ?? 0
    const cooled: RelicCopyRecord = {
      ...copy,
      cooldowns: {
        ...copy.cooldowns,
        [power.id]: at + RelicService.scaledMs(cooldown_s),
      },
    }
    await repository.relic.update(cooled)

    let summary: InstantEffectSummary
    let revealed: boolean
    let ends_at: number | null = null
    if (is_world) {
      revealed = power.hidden && !(await repository.relic.listKnowledge({ player_id }))
        .some(entry => entry.relic_code === copy.relic_code && entry.power_id === power.id)
      summary = await fireWorldPower({
        copy: cooled,
        power,
        player_id,
        target: cell_target,
        record_trigger: false,
        at,
      })
    } else {
      summary = await applyInstantEffects({
        copy: cooled,
        power,
        effects: [
          ...power.effects,
          ...(power.drawbacks ?? []),
        ].filter(effect => INSTANT_EFFECT_KINDS.has(effect.kind)),
        player_id,
        city_id,
        target: cell_target,
        at,
      })
      const duration_s = power.active?.duration_s
      if (duration_s && power.effects.some(effect => !INSTANT_EFFECT_KINDS.has(effect.kind))) {
        const effect_id = id()
        const effect_ends_at = at + RelicService.scaledMs(duration_s)
        ends_at = effect_ends_at
        await repository.relic.createEffect({
          id: effect_id,
          copy_id: copy.id,
          power_id: power.id,
          player_id,
          city_id,
          target: cell_target,
          started_at: at,
          ends_at: effect_ends_at,
        })
        await Factory.getJobQueue().scheduleRelicJob({
          kind: 'effect-end',
          effect_id,
          execute_at: effect_ends_at,
        })
        Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicEffectStarted, {
          player_id,
          copy_id: copy.id,
          power_id: power.id,
          ends_at: effect_ends_at,
        }))
      }
      revealed = await revealPower({
        player_id,
        copy: cooled,
        power,
        source: 'use',
        at,
      })
    }

    await Factory.getObjectiveRecorder().count({
      player_id,
      counter: 'relic_powers_used',
    })

    return {
      copy: cooled,
      power_id: power.id,
      summary,
      revealed,
      ends_at,
    }
  })
}

/** Job `relic.effect-end`: tells the holder a duration effect ended (hooks already ignore expired rows). */
export async function endRelicEffect({ effect_id }: {
  effect_id: string
}): Promise<void> {
  const effect = await Factory.getRepository().relic.getEffect(effect_id)
  if (!effect) {
    return
  }
  Factory.getEventBus().emit(AppEvent.RelicEffectEnded, {
    player_id: effect.player_id,
    copy_id: effect.copy_id,
    power_id: effect.power_id,
    ends_at: effect.ends_at,
  })
}
