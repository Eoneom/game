import { Factory } from '#adapter/factory'
import { onCopyAwakeForHolder } from '#app/command/relic/world-trigger'
import {
  cityView,
  relicName,
  writeRelicReport,
} from '#app/command/relic/shared'
import { spawnSite } from '#app/command/site/spawn'
import { revealWreckage } from '#app/command/wreckage/reveal'
import { WorldCellCache } from '#app/query/world/world-cells'
import { AppService } from '#app/service'
import type {
  RelicEffect,
  RelicPowerDefinition,
} from '#content/relics/schema'
import { AppEvent } from '#core/events'
import type { RelicCopyRecord } from '#core/relic/type'
import type { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { TroopService } from '#core/troop/service'
import { WreckageSource } from '#core/wreckage/type'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** What the instant effects of a power did, for the activation result and the `relic` report. */
export interface InstantEffectSummary {
  revealed_cells: number
  /** The disc around the target (map outline after « Relevé » / « Regard »). */
  revealed_center: Coordinates | null
  revealed_radius: number
  sites_spawned: number
  copies_awakened: number
  resources: Partial<Resource>
  troops_lost: { code: TroopCode, count: number }[]
  world_event_triggered: boolean
}

const emptySummary = (): InstantEffectSummary => ({
  revealed_cells: 0,
  revealed_center: null,
  revealed_radius: 0,
  sites_spawned: 0,
  copies_awakened: 0,
  resources: {},
  troops_lost: [],
  world_event_triggered: false,
})

const discCellIds = async (center: Coordinates, radius: number): Promise<string[]> => {
  const { cells } = await WorldCellCache.get(Factory.getRepository())
  return cells
    .filter(cell => Math.abs(cell.coordinates.x - center.x) + Math.abs(cell.coordinates.y - center.y) <= radius)
    .map(cell => cell.id)
}

/** Wakes every dormant held copy of a relic (`awaken_relic`, the 48 h study or the admin). */
export async function awakenCopy({
  copy,
  by,
  at,
}: {
  copy: RelicCopyRecord
  by: 'world_effect' | 'study' | 'admin'
  at: number
}): Promise<RelicCopyRecord> {
  const awake: RelicCopyRecord = {
    ...copy,
    dormant: false,
  }
  await Factory.getRepository().relic.update(awake)
  if (awake.player_id && awake.state !== 'unclaimed') {
    const player_id = awake.player_id
    await writeRelicReport({
      player_id,
      copy: awake,
      metadata: {
        event: 'awakened',
        city: await cityView(awake.city_id),
        by,
      },
      at,
    })
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicAwakened, {
      player_id,
      copy_id: awake.id,
      relic_code: awake.relic_code,
    }))
    await onCopyAwakeForHolder({
      copy: awake,
      at,
      acquired: false,
    })
  }
  return awake
}

/**
 * Applies the instant effects of a power (slice 050 « Effect vocabulary »), in the caller's transaction: resources
 * into the holding city, a toll on its troops, a revealed disc around the target, new public sites around the city,
 * awakened copies and the story world event through `WorldEventPort`. Duration effects are not handled here.
 */
export async function applyInstantEffects({
  copy,
  power,
  effects,
  player_id,
  city_id,
  target,
  at,
}: {
  copy: RelicCopyRecord
  power: RelicPowerDefinition
  effects: RelicEffect[]
  player_id: string
  city_id: string
  target: Coordinates | null
  at: number
}): Promise<InstantEffectSummary> {
  const repository = Factory.getRepository()
  const summary = emptySummary()
  const city = await repository.city.get(city_id)
  const city_cell = await repository.cell.getById(city.cell_id)

  for (const effect of effects) {
    switch (effect.kind) {
    case 'grant_resources': {
      const earnings = await AppService.getCityEarningsBySecond({
        city_id,
        player_id,
      })
      const amount = Math.floor(earnings[effect.resource] * effect.production_hours * 3600)
      if (amount <= 0) {
        break
      }
      const stock = await repository.resource_stock.getByCellId({ cell_id: city_cell.id })
      const {
        stock: next, deposited 
      } = stock.depositUpToCapacity({
        resource: {
          plastic: 0,
          mushroom: 0,
          plasma: 0,
          water: 0,
          [effect.resource]: amount,
        },
        warehouses_capacity: await AppService.getCityWarehousesCapacity({ city_id }),
      })
      await repository.resource_stock.updateOne(next)
      summary.resources[effect.resource] = (summary.resources[effect.resource] ?? 0) + deposited[effect.resource]
      break
    }
    case 'troop_toll': {
      const troops = await repository.troop.listInCell({
        cell_id: city_cell.id,
        player_id,
      })
      for (const troop of troops) {
        if (troop.count <= 0 || troop.movement_id !== null) {
          continue
        }
        if (effect.roles && !effect.roles.includes(TroopService.roleFor(troop.code))) {
          continue
        }
        const lost = Math.floor(troop.count * effect.ratio)
        if (lost <= 0) {
          continue
        }
        await repository.troop.updateOne(TroopEntity.create({
          ...troop,
          count: troop.count - lost,
        }))
        summary.troops_lost.push({
          code: troop.code,
          count: lost,
        })
      }
      break
    }
    case 'reveal_area': {
      const center = target ?? city_cell.coordinates
      const cell_ids = await discCellIds(center, effect.radius)
      const exploration = await repository.exploration.get({ player_id })
      await repository.exploration.updateOne(exploration.exploreCells(cell_ids))
      await revealWreckage({
        player_ids: [ player_id ],
        cell_ids,
        seen_at: at,
        source: WreckageSource.EXPLORATION,
      })
      summary.revealed_cells += cell_ids.length
      summary.revealed_center = center
      summary.revealed_radius = Math.max(summary.revealed_radius, effect.radius)
      break
    }
    case 'spawn_sites': {
      const sites = await spawnSite({
        type: effect.type,
        count: effect.count,
        region: {
          center: city_cell.coordinates,
          radius: effect.radius,
        },
        at,
      })
      summary.sites_spawned += sites.length
      break
    }
    case 'awaken_relic': {
      const sleeping = (await repository.relic.listCopies())
        .filter(candidate => candidate.relic_code === effect.relic && candidate.state === 'held' && candidate.dormant)
      for (const candidate of sleeping) {
        const locked = await repository.relic.getForUpdate(candidate.id)
        if (locked?.state === 'held' && locked.dormant) {
          await awakenCopy({
            copy: locked,
            by: 'world_effect',
            at,
          })
          summary.copies_awakened += 1
        }
      }
      break
    }
    case 'trigger_world_event': {
      const { fired } = await Factory.getWorldEventPort().triggerStory({
        code: effect.code,
        relic_code: copy.relic_code,
        power_id: power.id,
        at,
      })
      summary.world_event_triggered = summary.world_event_triggered || fired
      break
    }
    default:
      Factory.getLogger('app:command:relic:apply-effects').warn('not an instant effect', {
        relic: relicName(copy.relic_code),
        kind: effect.kind,
      })
    }
  }
  return summary
}

/** Instant effects among a power's effects and drawbacks (an active's toll is a drawback). */
export const INSTANT_EFFECT_KINDS = new Set<RelicEffect['kind']>([
  'grant_resources',
  'troop_toll',
  'reveal_area',
  'spawn_sites',
  'awaken_relic',
  'trigger_world_event',
])
