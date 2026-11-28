import { Factory } from '#adapter/factory'
import {
  applyInstantEffects,
  type InstantEffectSummary,
} from '#app/command/relic/apply-effects'
import {
  cityView,
  relicDefinition,
  writeRelicReport,
} from '#app/command/relic/shared'
import { runCommand } from '#command/run'
import type { RelicPowerDefinition } from '#content/relics/schema'
import { AppEvent } from '#core/events'
import { RelicError } from '#core/relic/error'
import { RelicService } from '#core/relic/service'
import type { RelicCopyRecord } from '#core/relic/type'
import type { Coordinates } from '#core/world/value/coordinates'

const heldForSeconds = (power: RelicPowerDefinition): number | null => {
  const trigger = power.world?.trigger
  return typeof trigger === 'object' ? trigger.held_for_s : null
}

/** A hidden power becomes known to the player (study, use or trigger); `true` when it was new. */
export async function revealPower({
  player_id,
  copy,
  power,
  source,
  at,
}: {
  player_id: string
  copy: RelicCopyRecord
  power: RelicPowerDefinition
  source: 'study' | 'use' | 'trigger' | 'admin'
  at: number
}): Promise<boolean> {
  if (!power.hidden) {
    return false
  }
  const added = await Factory.getRepository().relic.addKnowledge({
    player_id,
    relic_code: copy.relic_code,
    power_id: power.id,
    revealed_at: at,
    source,
  })
  if (added) {
    await writeRelicReport({
      player_id,
      copy,
      metadata: {
        event: 'power_revealed',
        city: await cityView(copy.city_id),
        by: source,
        power: {
          id: power.id,
          name: power.name,
        },
      },
      at,
    })
  }
  return added
}

/**
 * Fires a world power (slice 050 « Kinds »): its instant effects, the knowledge (a hidden world effect is revealed when
 * it fires), the `relic` report, the once-per-player record for `on_acquire` / `held_for` triggers and the broadcast
 * of its `announce` line to every connected player (never the holder's name or place).
 */
export async function fireWorldPower({
  copy,
  power,
  player_id,
  target = null,
  record_trigger,
  at,
}: {
  copy: RelicCopyRecord
  power: RelicPowerDefinition
  player_id: string
  target?: Coordinates | null
  /** `on_acquire` / `held_for`: fires once per player and copy. */
  record_trigger: boolean
  at: number
}): Promise<InstantEffectSummary> {
  const repository = Factory.getRepository()
  if (!copy.city_id) {
    throw new Error(RelicError.NOT_HELD)
  }
  const summary = await applyInstantEffects({
    copy,
    power,
    effects: power.effects,
    player_id,
    city_id: copy.city_id,
    target,
    at,
  })
  if (record_trigger) {
    await repository.relic.recordWorldTrigger({
      copy_id: copy.id,
      power_id: power.id,
      player_id,
      fired_at: at,
    })
  }
  await revealPower({
    player_id,
    copy,
    power,
    source: record_trigger ? 'trigger' : 'use',
    at,
  })
  await writeRelicReport({
    player_id,
    copy,
    metadata: {
      event: 'world_effect',
      city: await cityView(copy.city_id),
      power: {
        id: power.id,
        name: power.name,
      },
      effects: {
        revealed_cells: summary.revealed_cells,
        sites_spawned: summary.sites_spawned,
        copies_awakened: summary.copies_awakened,
        resources: summary.resources,
        troops_lost: summary.troops_lost,
        world_event_triggered: summary.world_event_triggered,
      },
    },
    at,
  })
  const message = power.world?.announce
  if (message) {
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicWorldEffect, {
      relic_code: copy.relic_code,
      message,
    }))
  }
  return summary
}

/**
 * A copy is (or becomes) awake in a holder's hands: `on_acquire` world powers fire now when this player never fired
 * them for this copy, `held_for` ones are scheduled (job `relic.world-trigger`, ignored on change of hands).
 */
export async function onCopyAwakeForHolder({
  copy,
  at,
  acquired,
}: {
  copy: RelicCopyRecord
  at: number
  /** Just acquired (`on_acquire` fires) rather than just awakened. */
  acquired: boolean
}): Promise<void> {
  const player_id = copy.player_id
  if (!player_id || copy.dormant || copy.state !== 'held') {
    return
  }
  const repository = Factory.getRepository()
  for (const power of relicDefinition(copy.relic_code).powers) {
    if (power.kind !== 'world' || !power.world) {
      continue
    }
    const fired = await repository.relic.hasFiredWorldTrigger({
      copy_id: copy.id,
      power_id: power.id,
      player_id,
    })
    if (fired) {
      continue
    }
    if (power.world.trigger === 'on_acquire' && acquired) {
      await fireWorldPower({
        copy,
        power,
        player_id,
        record_trigger: true,
        at,
      })
      continue
    }
    const held_for = heldForSeconds(power)
    if (held_for !== null) {
      await Factory.getJobQueue().scheduleRelicJob({
        kind: 'world-trigger',
        copy_id: copy.id,
        power_id: power.id,
        player_id,
        execute_at: at + RelicService.scaledMs(held_for),
      })
    }
  }
}

/**
 * Job `relic.world-trigger` (slice 050): a `held_for` world power fires when the same player still holds the copy,
 * awake, and has held it long enough; a copy in transit fires on arrival (rescheduled). Idempotent.
 */
export async function runRelicWorldTrigger({
  copy_id,
  power_id,
  player_id,
  at,
}: {
  copy_id: string
  power_id: string
  player_id: string
  at: number
}): Promise<void> {
  await runCommand('relic:world-trigger', async () => {
    const repository = Factory.getRepository()
    const copy = await repository.relic.getForUpdate(copy_id)
    if (!copy || copy.player_id !== player_id || copy.dormant) {
      return
    }
    const power = relicDefinition(copy.relic_code).powers.find(candidate => candidate.id === power_id)
    const held_for = power ? heldForSeconds(power) : null
    if (!power || held_for === null) {
      return
    }
    if (copy.state === 'in_transit' && copy.transit_arrive_at) {
      await Factory.getJobQueue().scheduleRelicJob({
        kind: 'world-trigger',
        copy_id,
        power_id,
        player_id,
        execute_at: copy.transit_arrive_at + 1000,
      })
      return
    }
    if (copy.state !== 'held' || (copy.acquired_at ?? at) + RelicService.scaledMs(held_for) > at + 1000) {
      return
    }
    if (await repository.relic.hasFiredWorldTrigger({
      copy_id,
      power_id,
      player_id,
    })) {
      return
    }
    await fireWorldPower({
      copy,
      power,
      player_id,
      record_trigger: true,
      at,
    })
  })
}
