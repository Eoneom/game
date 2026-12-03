import {
  BattleStack,
  BattleStateJson,
  isDefenseStack,
} from '#core/combat/type/battle-stack'
import { DefenseCode } from '#core/defense/constant/code'
import { PricingService } from '#core/pricing/service'
import {
  WRECKAGE_EXCLUDED_DEFENSES,
  WRECKAGE_HAUL_ORDER,
  WRECKAGE_SHARE,
} from '#core/wreckage/constant/share'
import { Wreckage } from '#core/wreckage/type'

export const NO_WRECKAGE: Wreckage = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
}

/** Battle wreckage (slice 048): what destroyed units leave on the cell, and how carriers take it. */
export class WreckageService {
  /**
   * `floor(Σ count × unit cost × share)` per resource over every destroyed line: both sides' losses (reinforcements
   * included), plus the defender stacks still standing on an attacker win (destroyed with the capture). Consumed
   * defenses are excluded and regrown mycelium walls subtracted. Unit costs are taken without reductions.
   */
  static fromBattle({
    state_json,
    attacker_wins,
    regrown_defenses = [],
  }: {
    state_json: Pick<BattleStateJson, 'cumulative_attacker_losses' | 'cumulative_defender_losses' | 'defender_stacks'>
    attacker_wins: boolean
    regrown_defenses?: { code: DefenseCode; count: number }[]
  }): Wreckage {
    const lines: BattleStack[] = [
      ...state_json.cumulative_attacker_losses,
      ...state_json.cumulative_defender_losses,
      ...(attacker_wins ? state_json.defender_stacks : []),
    ]
    const regrown = new Map<DefenseCode, number>()
    for (const line of regrown_defenses) {
      regrown.set(line.code, (regrown.get(line.code) ?? 0) + line.count)
    }

    const cost = {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
    }
    for (const line of lines) {
      let count = line.count
      // The militia costs nothing and leaves no wreckage (slice 070).
      if (count <= 0 || line.kind === 'militia') {
        continue
      }
      if (isDefenseStack(line)) {
        if (WRECKAGE_EXCLUDED_DEFENSES.includes(line.code)) {
          continue
        }
        const regrown_count = Math.min(count, regrown.get(line.code) ?? 0)
        if (regrown_count > 0) {
          regrown.set(line.code, (regrown.get(line.code) ?? 0) - regrown_count)
          count -= regrown_count
        }
        if (count <= 0) {
          continue
        }
      }
      const resource = isDefenseStack(line)
        ? PricingService.getDefenseCost({
          code: line.code,
          count,
          city_wall_level: 0,
        }).resource
        : PricingService.getTroopCost({
          code: line.code,
          count,
          cloning_factory_level: 0,
          replication_catalyst_level: 0,
        }).resource
      cost.plastic += resource.plastic
      cost.mushroom += resource.mushroom
      cost.plasma += resource.plasma
    }

    return {
      plastic: Math.floor(cost.plastic * WRECKAGE_SHARE.plastic),
      mushroom: Math.floor(cost.mushroom * WRECKAGE_SHARE.mushroom),
      plasma: Math.floor(cost.plasma * WRECKAGE_SHARE.plasma),
    }
  }

  /** Takes `min(storage, remaining capacity)` of plasma, then plastic, then mushroom. Capacity counts units. */
  static haul({
    storage,
    capacity,
  }: {
    storage: Wreckage
    capacity: number
  }): { hauled: Wreckage; storage: Wreckage } {
    let free = Math.max(0, Math.floor(capacity))
    const hauled: Wreckage = { ...NO_WRECKAGE }
    const left: Wreckage = {
      plastic: storage.plastic,
      mushroom: storage.mushroom,
      plasma: storage.plasma,
    }
    for (const key of WRECKAGE_HAUL_ORDER) {
      const taken = Math.min(left[key], free)
      hauled[key] = taken
      left[key] -= taken
      free -= taken
    }
    return {
      hauled,
      storage: left,
    }
  }

  static isEmpty(wreckage: Wreckage): boolean {
    return wreckage.plastic <= 0 && wreckage.mushroom <= 0 && wreckage.plasma <= 0
  }

  static add(a: Wreckage, b: Wreckage): Wreckage {
    return {
      plastic: a.plastic + b.plastic,
      mushroom: a.mushroom + b.mushroom,
      plasma: a.plasma + b.plasma,
    }
  }

  static total(wreckage: Wreckage): number {
    return wreckage.plastic + wreckage.mushroom + wreckage.plasma
  }
}
