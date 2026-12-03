import {
  attackContribution,
  lifeContribution,
} from '#core/combat/troop-combat'
import { defense_characteristics } from '#core/defense/constant/characteristic'
import type { DefenseCode } from '#core/defense/constant/code'
import { CombatRole } from '#core/troop/constant/combat-role'
import { TroopCode } from '#core/troop/constant/code'
import { troop_characteristics } from '#core/troop/constant/characteristic'
import { WORLD_SIZE } from '#core/world/constant/size'
import type { Coordinates } from '#core/world/value/coordinates'
import { seededUnit } from '#core/world-event/calendar'
import {
  HORDE_LOOT_SHARE,
  HORDE_MIN_POWER,
  HORDE_ORIGIN_MAX_DISTANCE,
  HORDE_ORIGIN_MIN_DISTANCE,
  HORDE_STAGGER_MAX_MS,
  HORDE_WARNING_LEAD_MS,
  HORDE_WAVE_FACTORS,
  HORDE_WAVE_INTERVAL_MS,
} from '#core/world-event/constant/rules'
import { manhattan } from '#core/world-event/region'
import {
  MILITIA_ATTACK,
  MILITIA_LIFE,
} from '#core/occupation/constant'
import type { Resource } from '#shared/resource'

type Stack = { code: TroopCode, count: number }

/** Σ (attack + life) of the combat stacks, with the regular characteristics (as `IntelService.estimateStrength`). */
export const troopPower = (stacks: Stack[]): number => stacks
  .filter(stack => troop_characteristics[stack.code].combat_role === CombatRole.COMBAT)
  .reduce((sum, stack) => sum + attackContribution(stack) + lifeContribution(stack), 0)

/** Σ (attack + life) of city defenses (round-1 attack for batteries). */
const defensePower = (defenses: { code: DefenseCode, count: number }[]): number => defenses.reduce((sum, defense) => {
  const characteristic = defense_characteristics[defense.code]
  return sum + defense.count * ((characteristic.attack_by_round?.[0] ?? characteristic.attack) + characteristic.life)
}, 0)

/**
 * City power at spawn (slice 053 « City power and horde size »): the stationed defence (owner troops, reinforcements,
 * defenses on the cell and the militia, slice 070) or the empire share (every combat troop of the owner / number of cities), the larger.
 */
export const cityPower = ({
  stationed,
  reinforcements,
  defenses,
  militia = 0,
  empire_troops,
  city_count,
}: {
  stationed: Stack[]
  reinforcements: Stack[]
  defenses: { code: DefenseCode, count: number }[]
  /** The city's current militia (slice 070), worth a basic combat unit each. */
  militia?: number
  empire_troops: Stack[]
  city_count: number
}): number => {
  const stationed_power = troopPower(stationed) + troopPower(reinforcements) + defensePower(defenses)
    + Math.max(0, militia) * (MILITIA_ATTACK + MILITIA_LIFE)
  const empire_share = troopPower(empire_troops) / Math.max(1, city_count)
  return Math.round(Math.max(stationed_power, empire_share))
}

/** Wave factors for a horde of `wave_count` waves (24 h → 4, 36 h → 6, 48 h → 8). */
const waveFactor = (wave: number): number => HORDE_WAVE_FACTORS[Math.min(wave, HORDE_WAVE_FACTORS.length - 1)]

export const hordePower = ({
  city_power,
  wave,
  difficulty,
}: {
  city_power: number
  wave: number
  difficulty: number
}): number => Math.round(Math.max(HORDE_MIN_POWER, city_power) * waveFactor(wave) * difficulty)

const HORDE_SHARES: { code: TroopCode, share: number }[] = [
  {
    code: TroopCode.PENITENT_HORDE,
    share: 0.35,
  },
  {
    code: TroopCode.HEMORRHAGE_CULTIST,
    share: 0.25,
  },
  {
    code: TroopCode.WRAITH_LANCER,
    share: 0.2,
  },
  {
    code: TroopCode.CINDER_TITAN,
    share: 0.2,
  },
]

/** Combat units of one horde: each unit's share of the power divided by its attack + life (at least 1). */
export const hordeComposition = (horde_power: number): Stack[] => HORDE_SHARES.map(({
  code,
  share,
}) => {
  const per_unit = troopPower([
    {
      code,
      count: 1,
    },
  ])
  return {
    code,
    count: Math.max(1, Math.round(horde_power * share / per_unit)),
  }
})

/** Bone carts for 20 % of the unsheltered lootable stock; none when nothing is lootable. */
export const boneCarts = (lootable_total: number): number => {
  if (lootable_total <= 0) {
    return 0
  }
  const capacity = troop_characteristics[TroopCode.BONE_CART].transport_capacity
  return Math.ceil(HORDE_LOOT_SHARE * lootable_total / Math.max(1, capacity))
}

/** Lootable stock: what the shelter does not protect. */
export const lootableTotal = (stock: Resource, sheltered: Resource): number => (Object.keys(stock) as (keyof Resource)[]).reduce((sum, key) => sum + Math.max(0, stock[key] - sheltered[key]), 0)

/** Wave `k` time, its spawn (one hour before) and the arrival of one city (seeded stagger in [0, 20 min]). */
export const waveAt = (starts_at: number, wave: number, scale: number): number => starts_at + Math.ceil(wave * HORDE_WAVE_INTERVAL_MS / scale)

export const waveSpawnAt = (starts_at: number, wave: number, scale: number): number => waveAt(starts_at, wave, scale) - Math.ceil(HORDE_WARNING_LEAD_MS / scale)

export const waveStagger = ({
  event_id,
  wave,
  city_id,
  scale,
}: {
  event_id: string
  wave: number
  city_id: string
  scale: number
}): number => Math.floor(seededUnit(`${event_id}:${wave}:${city_id}`) * HORDE_STAGGER_MAX_MS / scale)

export const waveCount = (duration_ms: number, scale: number): number => Math.max(1, Math.round(duration_ms * scale / HORDE_WAVE_INTERVAL_MS))

/**
 * Origin of a horde: a passable cell without settlement at Manhattan distance 6–10 from the city, seeded; the
 * nearest allowed distance band is widened when nothing qualifies; `null` when the map has no such cell.
 */
export const pickHordeOrigin = ({
  city,
  seed,
  isAllowed,
}: {
  city: Coordinates
  seed: string
  isAllowed: (cell: Coordinates) => boolean
}): Coordinates | null => {
  for (const [
    min,
    max,
  ] of [
      [
        HORDE_ORIGIN_MIN_DISTANCE,
        HORDE_ORIGIN_MAX_DISTANCE,
      ],
      [
        2,
        HORDE_ORIGIN_MAX_DISTANCE * 2,
      ],
    ]) {
    const ring: Coordinates[] = []
    for (let dy = -max; dy <= max; dy += 1) {
      for (let dx = -max; dx <= max; dx += 1) {
        const cell = {
          x: city.x + dx,
          y: city.y + dy,
        }
        const distance = manhattan(city, cell)
        if (distance < min || distance > max || cell.x < 1 || cell.y < 1 || cell.x > WORLD_SIZE || cell.y > WORLD_SIZE) {
          continue
        }
        if (isAllowed(cell)) {
          ring.push(cell)
        }
      }
    }
    if (ring.length > 0) {
      return ring[Math.floor(seededUnit(seed) * ring.length)]
    }
  }
  return null
}

