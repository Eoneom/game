import { Factory } from '#adapter/factory'
import {
  acquireCopy,
  cityView,
  clearCopyActivity,
  disperseCopy,
  relicName,
  writeRelicReport,
} from '#app/command/relic/shared'
import { loadActiveRelicEffects } from '#app/query/relic/effects'
import type {
  RelicCaptureEntry,
  RelicCaptureResult,
} from '#app/port/relic'
import { BuildingCode } from '#core/building/constant/code'
import { AppEvent } from '#core/events'
import { RelicModifiers } from '#core/relic/modifiers'
import { RelicService } from '#core/relic/service'
import {
  pickEvacuationCity,
  theftChance,
} from '#core/relic/theft'
import type { RelicCopyRecord } from '#core/relic/type'
import type { Coordinates } from '#core/world/value/coordinates'

const round = (value: number) => Math.round(value * 10_000) / 10_000

/**
 * Theft step of a capture (slice 050 « Theft on capture »), in `applyBattleOutcomes` after the ownership transfer: a
 * reserved copy loses its rebuild (no refund) and is dispersed; each held copy is stolen with
 * `p = clamp(0.55 − 0.08 × Reliquaire + 0.10 × [carrier] + Σ deltas, 0.10, 0.90)` (roll from the random source),
 * else evacuated to the defender's best other city (« Plus aucun refuge » counts as stolen). A thief who cannot hold
 * it disperses it. Copies in transit are not in the city.
 */
export async function captureCityRelics({
  city_id,
  city_coordinates,
  attacker_player_id,
  defender_player_id,
  attacker_has_carrier,
  at,
}: {
  city_id: string
  city_coordinates: Coordinates
  attacker_player_id: string
  defender_player_id: string
  attacker_has_carrier: boolean
  at: number
}): Promise<RelicCaptureResult> {
  const repository = Factory.getRepository()
  const copies = await repository.relic.lockByCity({ city_id })
  const entries: RelicCaptureEntry[] = []
  if (copies.length === 0) {
    return {
      city_id,
      entries,
    }
  }

  // The Reliquaire and the defender's relic deltas as they stood when the city fell.
  const reliquary_level = await repository.building.getLevel({
    city_id,
    code: BuildingCode.RELIQUARY,
  })
  const defender_effects = await loadActiveRelicEffects({
    player_id: defender_player_id,
    at,
  })
  const delta = RelicModifiers.theftDelta(defender_effects, city_id)
  const p_theft = theftChance({
    reliquary_level,
    attacker_has_carrier,
    delta,
  })

  for (const copy of copies) {
    if (copy.state === 'reserved') {
      const previous_player_id = copy.player_id ?? defender_player_id
      await disperseCopy({
        copy,
        reason: 'rebuild_city_captured',
        at,
      })
      entries.push(entry(copy, {
        result: 'dispersed',
        p_theft: 0,
        roll: 0,
        previous_player_id,
        new_player_id: null,
        evacuated_to_city_id: null,
        no_refuge: false,
      }))
      continue
    }
    if (copy.state !== 'held' || copy.player_id !== defender_player_id) {
      continue
    }
    const roll = round(Factory.getRandomSource().next())
    let stolen = roll < p_theft
    let refuge: string | null = null
    let no_refuge = false
    if (!stolen) {
      refuge = await evacuationCity({
        defender_player_id,
        lost_city_id: city_id,
        from: city_coordinates,
      })
      if (!refuge) {
        stolen = true
        no_refuge = true
      }
    }

    if (stolen) {
      await clearCopyActivity(copy)
      const thief_copies = await repository.relic.lockByPlayer({ player_id: attacker_player_id })
      if (RelicService.canHold(thief_copies, copy.relic_code) === 'ok') {
        const theft_copy: RelicCopyRecord = {
          ...copy,
          dormant: copy.dormant,
        }
        await acquireCopy({
          copy: theft_copy,
          player_id: attacker_player_id,
          city_id,
          via: 'theft',
          at,
        })
        Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicLost, {
          player_id: defender_player_id,
          copy_id: copy.id,
          relic_code: copy.relic_code,
          reason: 'stolen',
        }))
        entries.push(entry(copy, {
          result: 'stolen',
          p_theft,
          roll,
          previous_player_id: defender_player_id,
          new_player_id: attacker_player_id,
          evacuated_to_city_id: null,
          no_refuge,
        }))
      } else {
        await disperseCopy({
          copy,
          reason: 'thief_cannot_hold',
          at,
        })
        entries.push(entry(copy, {
          result: 'dispersed',
          p_theft,
          roll,
          previous_player_id: defender_player_id,
          new_player_id: null,
          evacuated_to_city_id: null,
          no_refuge,
        }))
      }
      continue
    }

    // Evacuated: moved at once to the defender's refuge, effects of the old city end.
    await clearCopyActivity(copy)
    await repository.relic.update({
      ...copy,
      city_id: refuge,
    })
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.RelicLost, {
      player_id: defender_player_id,
      copy_id: copy.id,
      relic_code: copy.relic_code,
      reason: 'evacuated',
    }))
    entries.push(entry(copy, {
      result: 'evacuated',
      p_theft,
      roll,
      previous_player_id: defender_player_id,
      new_player_id: null,
      evacuated_to_city_id: refuge,
      no_refuge: false,
    }))
  }

  Factory.getLogger('app:command:relic:capture').info('relic theft rolls', {
    city_id,
    p_theft,
    entries: entries.map(line => ({
      code: line.code,
      result: line.result,
      roll: line.roll,
    })),
  })
  return {
    city_id,
    entries,
  }
}

const entry = (copy: RelicCopyRecord, rest: Omit<RelicCaptureEntry, 'code' | 'name' | 'copy_id' | 'copy_index'>): RelicCaptureEntry => ({
  code: copy.relic_code,
  name: relicName(copy.relic_code),
  copy_id: copy.id,
  copy_index: copy.copy_index,
  ...rest,
})

/** The defender's other city with the highest Reliquaire, then the nearest, then the oldest; `null` without one. */
async function evacuationCity({
  defender_player_id,
  lost_city_id,
  from,
}: {
  defender_player_id: string
  lost_city_id: string
  from: Coordinates
}): Promise<string | null> {
  const repository = Factory.getRepository()
  const cities = (await repository.city.list({ player_id: defender_player_id })).filter(city => city.id !== lost_city_id)
  const candidates = await Promise.all(cities.map(async (city, order) => ({
    city_id: city.id,
    coordinates: (await repository.cell.getById(city.cell_id)).coordinates,
    reliquary_level: await repository.building.getLevel({
      city_id: city.id,
      code: BuildingCode.RELIQUARY,
    }),
    order,
  })))
  return pickEvacuationCity(candidates, from)?.city_id ?? null
}

/** The `relic` reports of a capture: thief and victim for a theft, the owner for an evacuation (dispersals wrote theirs). */
export async function writeCaptureRelicReports({
  capture,
  attacker_report_id,
  defender_report_id,
  at,
}: {
  capture: RelicCaptureResult
  attacker_report_id: string
  defender_report_id: string
  at: number
}): Promise<void> {
  const city = await cityView(capture.city_id)
  for (const line of capture.entries) {
    const copy = {
      id: line.copy_id,
      relic_code: line.code,
      copy_index: line.copy_index,
    }
    if (line.result === 'stolen' && line.new_player_id) {
      for (const [
        player_id,
        role,
        battle_report_id,
      ] of [
          [
            line.new_player_id,
            'thief',
            attacker_report_id,
          ],
          [
            line.previous_player_id,
            'victim',
            defender_report_id,
          ],
        ] as const) {
        await writeRelicReport({
          player_id,
          copy,
          metadata: {
            event: 'stolen',
            city,
            theft: {
              role,
              battle_report_id,
              p_theft: line.p_theft,
              roll: line.roll,
              no_refuge: line.no_refuge,
            },
          },
          at,
        })
      }
    }
    if (line.result === 'evacuated') {
      await writeRelicReport({
        player_id: line.previous_player_id,
        copy,
        metadata: {
          event: 'evacuated',
          city: await cityView(line.evacuated_to_city_id),
          from_city: city,
          to_city: await cityView(line.evacuated_to_city_id),
          theft: {
            role: 'victim',
            battle_report_id: defender_report_id,
            p_theft: line.p_theft,
            roll: line.roll,
            no_refuge: false,
          },
        },
        at,
      })
    }
  }
}
