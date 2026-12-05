import { RequestError } from '@eoneom/api-client'
import { isTerrain } from '#core/world/value/terrain'
import {
  NextFunction,
  Request,
  Response,
} from 'express'
import {
  AdminCombatSimulatorRequest,
  AdminCombatSimulatorResponse,
} from '@eoneom/api-client/src/endpoints/admin/combat-simulator'
import {
  type CombatSimulatorTechnologyLevels,
  simulateAdminCombat,
} from '#app/query/admin/combat-simulator'
import { BattleStack } from '#core/combat/type/battle-stack'
import {
  parseCityPlasma,
  parseDefenseStacks
} from '#web/handler/admin/combat-simulator/parse-defenses'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { TroopCode } from '#core/troop/constant/code'

const TROOP_CODE_VALUES = new Set<string>(Object.values(TroopCode))
const COMBAT_STRATEGY_VALUES = new Set<string>(Object.values(CombatStrategy))
function parseStacks(
  raw: unknown,
): { ok: true; stacks: BattleStack[] } | { ok: false; error_code: RequestError } {
  if (!Array.isArray(raw)) {
    return { ok: false, error_code: RequestError.TROOPS_NOT_FOUND }
  }

  const stacks: BattleStack[] = []
  const seen_troop_codes = new Set<string>()

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      return { ok: false, error_code: RequestError.TROOPS_NOT_FOUND }
    }
    const troop_code = (entry as { troop_code?: unknown }).troop_code
    const count = (entry as { count?: unknown }).count

    if (typeof troop_code !== 'string' || !TROOP_CODE_VALUES.has(troop_code)) {
      return { ok: false, error_code: RequestError.TROOP_CODE_NOT_FOUND }
    }
    if (seen_troop_codes.has(troop_code)) {
      return { ok: false, error_code: RequestError.TROOP_CODE_DUPLICATE }
    }
    seen_troop_codes.add(troop_code)
    if (
      typeof count !== 'number'
      || !Number.isInteger(count)
      || count < 0
    ) {
      return { ok: false, error_code: RequestError.COUNT_NOT_FOUND }
    }

    stacks.push({
      code: troop_code as TroopCode,
      count,
    })
  }

  return { ok: true, stacks }
}

function parseStrategy(
  raw: unknown,
): { ok: true; strategy: CombatStrategy } | { ok: false; error_code: RequestError } {
  if (typeof raw !== 'string' || !COMBAT_STRATEGY_VALUES.has(raw)) {
    return { ok: false, error_code: RequestError.COMBAT_STRATEGY_NOT_FOUND }
  }
  return { ok: true, strategy: raw as CombatStrategy }
}

function parseTechnologyLevel(raw: unknown): number | null {
  if (raw === undefined) {
    return 0
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    return null
  }
  return raw
}

/** One side's Arsenal and Fortification levels; omitted = 0 each. */
function parseTechnologyLevels(raw: unknown): { ok: true; levels: CombatSimulatorTechnologyLevels } | { ok: false; error_code: RequestError } {
  if (raw === undefined || raw === null) {
    return {
      ok: true,
      levels: {
        ballistic_alloys: 0,
        organic_plating: 0,
        fortification: 0,
      },
    }
  }
  if (typeof raw !== 'object') {
    return {
      ok: false,
      error_code: RequestError.TECHNOLOGY_LEVEL_NOT_FOUND
    }
  }
  const ballistic_alloys = parseTechnologyLevel((raw as { ballistic_alloys?: unknown }).ballistic_alloys)
  const organic_plating = parseTechnologyLevel((raw as { organic_plating?: unknown }).organic_plating)
  const fortification = parseTechnologyLevel((raw as { fortification?: unknown }).fortification)
  if (ballistic_alloys === null || organic_plating === null || fortification === null) {
    return {
      ok: false,
      error_code: RequestError.TECHNOLOGY_LEVEL_NOT_FOUND
    }
  }
  return {
    ok: true,
    levels: {
      ballistic_alloys,
      organic_plating,
      fortification,
    },
  }
}

/** Militia units of one side (slice 070): a non-negative integer, omitted = none. */
function parseMilitia(raw: unknown): { ok: true, count: number } | { ok: false } {
  if (raw === undefined || raw === null) {
    return {
      ok: true,
      count: 0,
    }
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
    return { ok: false }
  }
  return {
    ok: true,
    count: raw,
  }
}

export const adminCombatSimulatorPostHandler = async (
  // No route params; the body is untrusted until each field is parsed below.
  req: Request<object, AdminCombatSimulatorResponse, Partial<Record<keyof AdminCombatSimulatorRequest, unknown>>>,
  res: Response<AdminCombatSimulatorResponse>,
  next: NextFunction,
) => {
  const attacker_parsed = parseStacks(req.body.attacker_stacks)
  if (!attacker_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: attacker_parsed.error_code,
    })
  }

  const defender_parsed = parseStacks(req.body.defender_stacks)
  if (!defender_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: defender_parsed.error_code,
    })
  }

  const defender_defenses_parsed = parseDefenseStacks(req.body.defender_defense_stacks)
  if (!defender_defenses_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: defender_defenses_parsed.error_code,
    })
  }

  const city_plasma_parsed = parseCityPlasma(req.body.defender_city_plasma)
  if (!city_plasma_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: city_plasma_parsed.error_code,
    })
  }

  const attacker_strategy_parsed = parseStrategy(req.body.attacker_strategy)
  if (!attacker_strategy_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: attacker_strategy_parsed.error_code,
    })
  }

  const defender_strategy_parsed = parseStrategy(req.body.defender_strategy)
  if (!defender_strategy_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: defender_strategy_parsed.error_code,
    })
  }

  const attacker_levels_parsed = parseTechnologyLevels(req.body.attacker_technology_levels)
  if (!attacker_levels_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: attacker_levels_parsed.error_code,
    })
  }

  const defender_levels_parsed = parseTechnologyLevels(req.body.defender_technology_levels)
  if (!defender_levels_parsed.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: defender_levels_parsed.error_code,
    })
  }

  const defender_militia = parseMilitia(req.body.defender_militia)
  const attacker_militia = parseMilitia(req.body.attacker_militia)
  if (!defender_militia.ok || !attacker_militia.ok) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.COUNT_NOT_FOUND,
    })
  }

  // Battle cell terrain (slice 055 §7): the defender's troop multiplier; omitted = neutral.
  const terrain = req.body.terrain
  if (terrain !== undefined && terrain !== null && !(typeof terrain === 'string' && isTerrain(terrain))) {
    return res.status(400).json({
      status: 'nok',
      error_code: 'admin:combat-simulator:invalid-terrain',
    })
  }

  try {
    const data = simulateAdminCombat({
      attacker_stacks: attacker_parsed.stacks,
      defender_stacks: defender_parsed.stacks,
      defender_defense_stacks: defender_defenses_parsed.stacks,
      attacker_strategy: attacker_strategy_parsed.strategy,
      defender_strategy: defender_strategy_parsed.strategy,
      attacker_technology_levels: attacker_levels_parsed.levels,
      defender_technology_levels: defender_levels_parsed.levels,
      attacker_militia: attacker_militia.count,
      defender_militia: defender_militia.count,
      terrain: typeof terrain === 'string' && isTerrain(terrain) ? terrain : null,
      ...(city_plasma_parsed.plasma !== undefined ? { defender_city_plasma: city_plasma_parsed.plasma } : {}),
    })

    return res.json({
      status: 'ok',
      data,
    })
  } catch (err) {
    next(err)
  }
}
