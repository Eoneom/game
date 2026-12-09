import { aiAttackMode } from '#core/player/system/goal/occupation'
import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { defense_characteristics } from '#core/defense/constant/characteristic'
import { exchange_lot_size } from '#core/exchange/constant/lot'
import { ExchangeResource } from '#core/exchange/value/resource'
import { OutpostType } from '#core/outpost/constant/type'
import { PricingService } from '#core/pricing/service'
import { RankingService } from '#core/ranking/service'
import { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopService } from '#core/troop/service'
import { WorldService } from '#core/world/service'
import { BASE_STEP } from '#core/world/constant/terrain'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'
import {
  SYSTEM_ARMY_POWER_UNIT_VALUE,
  SYSTEM_OUTPOST_TRANSPORT_FILL_RATIO,
  SYSTEM_REACH_STEPS,
  SYSTEM_SCOUTS_PER_CITY,
  SYSTEM_SPY_REPORT_MAX_AGE_HOURS,
  SYSTEM_WRECKAGE_MAX_DISTANCE,
  SYSTEM_RAID_MAX_DISTANCE,
  SYSTEM_CITY_SITE_MAX_STEPS,
  SYSTEM_CITY_SITE_MIN_STEPS,
} from '#core/player/system/constants'
import {
  chainItemLabel,
  isChainItemStartable,
  isTroopUnlocked,
  requirementChain,
  type ChainLevels,
  type ChainTarget,
} from '#core/player/system/goal/chain'
import {
  computeDeficits,
  NEUTRAL_DEFICITS,
  type AiDeficits,
} from '#core/player/system/goal/deficit'
import {
  bestGatherResource,
  outpostPathFactor,
  pickOutpostToAbandon,
  rankOutpostCandidates,
  spreadCandidates,
} from '#core/player/system/goal/outpost'
import {
  escortSize,
  isCitySiteCandidate,
  isGrowingCity,
  nextBuildOrderItem,
  pickCitySite,
  pickEscort,
} from '#core/player/system/goal/city'
import {
  buildingCost,
  needsSolarBefore,
  pickEconomyUpgrade,
  SYSTEM_ECONOMY_RESEARCH,
  warehouseFor,
} from '#core/player/system/goal/economy'
import {
  affordableArmyPower,
  aiResearchOrder,
  disbandSteps,
  recruitBlockedByUpkeep,
  refectoryCity,
  refectoryWeight,
} from '#core/player/system/goal/upkeep'
import {
  affordableUnits,
  combatUnitCount,
  pickCombatUnit,
  troopUnitCost,
} from '#core/player/system/goal/army'
import {
  defenseFillRatio,
  planSystemDefenseBuild,
  reactToAttack,
  recentThreats,
} from '#core/player/system/goal/defense'
import {
  carriersForLoot,
  isFairTarget,
  needsSpyReport,
  scoreRaid,
  type RaidCandidate,
} from '#core/player/system/goal/attack'
import {
  caravanLots,
  decideTradeOrder,
  ordersToRenew,
} from '#core/player/system/goal/trade'
import { armyPower, pacingBuildingLevels } from '#core/player/system/goal/pacing'
import {
  AI_AMBUSH_EVALUATION_HOURS,
  AI_MAX_OPEN_INTERCEPTIONS,
  AMBUSH_CADENCE_REASON,
  ambushCell,
  ambushParty,
  combatTroopsOf,
  interceptionStrategy,
  mayEvaluateInterception,
  openInterceptions,
  spareTroops,
} from '#core/player/system/goal/field'
import { decodePath } from '#core/world/path/encoding'
import {
  simulatedDefenderModifiers,
  winningStrategy,
} from '#core/player/system/goal/battle'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { REDIRECT_REGROUP_MS } from '#core/troop/post/constant'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import {
  addTroops,
  countOf,
  gameHoursMs,
  rosterFor,
  type AiRoster,
} from '#core/player/system/goal/roster'
import {
  AiGoalCode,
  type AiCandidateStep,
  type AiChainStepView,
  type AiCity,
  type AiGoalPlan,
  type AiGoalStatus,
  type AiKnownCell,
  type AiKnownSettlement,
  type AiMoveTroops,
  type AiOutpost,
  type AiState,
  type AiTroops,
} from '#core/player/system/goal/type'

/** Read-only helpers shared by the goal builders of one tick. */
type Ctx = {
  state: AiState
  roster: AiRoster
  deficits: AiDeficits
  capital: AiCity
  /** Building levels at or above the pacing target. */
  ahead: boolean
  gatherers_unlocked: boolean
  carriers_unlocked: boolean
  /** Destinations of own `base` movements (claims, staffing, founders). */
  targeted: Set<string>
  /** Cells explore movements are heading to. */
  exploring: Set<string>
  /** Own troops away from each cell on a trip that brings them back (transports, pickups), by `x,y`. */
  outbound_by_cell: Map<string, AiTroops>
}

const key = (point: { x: number, y: number }): string => `${point.x},${point.y}`

const ZERO: Resource = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

const addResource = (left: Resource, right: Resource): Resource => ({
  plastic: left.plastic + right.plastic,
  mushroom: left.mushroom + right.mushroom,
  plasma: left.plasma + right.plasma,
  water: left.water + right.water,
})

export const canAfford = (stock: Resource, cost: Resource): boolean => stock.plastic >= cost.plastic
  && stock.mushroom >= cost.mushroom
  && stock.plasma >= cost.plasma
  && stock.water >= cost.water

const coordinatesOf = (cell: { x: number, y: number }): Coordinates => ({
  x: cell.x,
  y: cell.y,
})

const levelsOf = (ctx: Ctx, city: AiCity): ChainLevels => ({
  building: city.levels,
  technology: ctx.state.technologies,
})

const projectedOf = (ctx: Ctx, city: AiCity): ChainLevels => ({
  building: city.projected,
  technology: ctx.state.projected_technologies,
})

const distance = (left: { x: number, y: number }, right: { x: number, y: number }): number => WorldService.getDistance({
  origin: coordinatesOf(left),
  destination: coordinatesOf(right),
}) / BASE_STEP

function nearestCity(ctx: Ctx, point: { x: number, y: number }, filter: (city: AiCity) => boolean = () => true): AiCity | null {
  let best: AiCity | null = null
  let best_distance = Infinity
  for (const city of ctx.state.cities) {
    if (!filter(city)) {
      continue
    }
    const value = distance(city.cell, point)
    if (value < best_distance) {
      best_distance = value
      best = city
    }
  }
  return best
}

/** Rough travel time (real ms) of a movement: straight line with a terrain slack, slowest unit. */
function travelMs(origin: { x: number, y: number }, destination: { x: number, y: number }, codes: TroopCode[]): number {
  if (codes.length === 0) {
    return 0
  }
  return TroopService.getMovementDuration({
    distance: distance(origin, destination) * BASE_STEP * 1.25,
    troop_codes: codes,
  })
}

/** The research city: the highest research lab. */
function researchCity(ctx: Ctx): AiCity {
  return [ ...ctx.state.cities ].sort((left, right) => (right.levels[BuildingCode.RESEARCH_LAB] ?? 0) - (left.levels[BuildingCode.RESEARCH_LAB] ?? 0))[0] ?? ctx.capital
}

const PRODUCTION_BUILDINGS: ReadonlySet<BuildingCode> = new Set([
  BuildingCode.RECYCLING_PLANT,
  BuildingCode.MUSHROOM_FARM,
  BuildingCode.SOLAR_PANEL,
  BuildingCode.PLASTIC_WAREHOUSE,
  BuildingCode.MUSHROOM_WAREHOUSE,
])

function rawUpgrade(ctx: Ctx, city: AiCity, building: BuildingCode, level: number, why: string): AiCandidateStep {
  return {
    step: {
      kind: 'upgrade',
      city_id: city.id,
      building,
      level,
    },
    queue: {
      kind: 'building',
      city_id: city.id,
    },
    pay_city_id: city.id,
    cost: buildingCost(city, ctx.state, building, level),
    raises_income: PRODUCTION_BUILDINGS.has(building),
    label: `[b:${building}] ${level} · ${city.name}${why ? ` (${why})` : ''}`,
  }
}

/** An upgrade, replaced by the warehouse it does not fit in or by the solar level it needs first. */
function upgradeStep(ctx: Ctx, city: AiCity, building: BuildingCode, level: number, why = ''): AiCandidateStep {
  if (level !== (city.projected[building] ?? 0) + 1) {
    return rawUpgrade(ctx, city, building, level, why)
  }
  const cost = buildingCost(city, ctx.state, building, level)
  const warehouse = warehouseFor(city, ctx.state, cost)
  if (warehouse && warehouse !== building) {
    return rawUpgrade(ctx, city, warehouse, (city.projected[warehouse] ?? 0) + 1, `pour [b:${building}] ${level}`)
  }
  if (building !== BuildingCode.SOLAR_PANEL && needsSolarBefore(city, ctx.state, building)) {
    return rawUpgrade(ctx, city, BuildingCode.SOLAR_PANEL, (city.projected[BuildingCode.SOLAR_PANEL] ?? 0) + 1, `énergie pour [b:${building}] ${level}`)
  }
  return rawUpgrade(ctx, city, building, level, why)
}

function researchStep(ctx: Ctx, technology: TechnologyCode, level: number, why = ''): AiCandidateStep {
  const city = researchCity(ctx)
  const cost = PricingService.getTechnologyLevelCost({
    code: technology,
    level,
    research_lab_level: city.levels[BuildingCode.RESEARCH_LAB] ?? 0,
  }).resource
  const warehouse = warehouseFor(city, ctx.state, cost)
  if (warehouse) {
    return rawUpgrade(ctx, city, warehouse, (city.projected[warehouse] ?? 0) + 1, `pour [t:${technology}] ${level}`)
  }
  return {
    step: {
      kind: 'research',
      city_id: city.id,
      technology,
      level,
    },
    queue: { kind: 'research' },
    pay_city_id: city.id,
    cost,
    label: `[t:${technology}] ${level}${why ? ` (${why})` : ''}`,
  }
}

function recruitStep(ctx: Ctx, city: AiCity, troop: TroopCode, count: number, why = ''): AiCandidateStep {
  const unit = troopUnitCost(city, ctx.state, troop)
  const warehouse = warehouseFor(city, ctx.state, unit)
  if (warehouse) {
    return rawUpgrade(ctx, city, warehouse, (city.projected[warehouse] ?? 0) + 1, `pour [u:${troop}]`)
  }
  return {
    step: {
      kind: 'recruit',
      city_id: city.id,
      troop,
      count,
    },
    queue: {
      kind: 'recruit',
      city_id: city.id,
    },
    pay_city_id: city.id,
    cost: troopUnitCost(city, ctx.state, troop, count),
    label: `${count} × [u:${troop}] · ${city.name}${why ? ` (${why})` : ''}`,
  }
}

function moveStep({
  kind,
  purpose,
  origin_cell,
  destination,
  troops,
  label,
  resources,
}: {
  kind: 'base' | 'explore' | 'spy' | 'collect' | 'transport' | 'caravan'
  purpose?: 'claim' | 'staff' | 'found' | 'evacuate' | 'reinforce' | 'return'
  origin_cell: { id: string, x: number, y: number }
  destination: { x: number, y: number }
  troops: AiMoveTroops
  label: string
  resources?: Resource
}): AiCandidateStep {
  const origin = coordinatesOf(origin_cell)
  const target = coordinatesOf(destination)
  const step = kind === 'base'
    ? {
      kind,
      purpose: purpose ?? 'staff',
      origin,
      destination: target,
      troops,
    } as const
    : kind === 'transport' || kind === 'caravan'
      ? {
        kind,
        origin,
        destination: target,
        troops,
        resources: resources ?? ZERO,
      } as const
      : {
        kind,
        origin,
        destination: target,
        troops,
      } as const
  return {
    step,
    queue: { kind: 'movement' },
    uses_troops: {
      cell_id: origin_cell.id,
      troops,
    },
    label,
  }
}

/** The chain toward `target` in `city`: its view and the next startable building and technology levels. */
function chainSteps(ctx: Ctx, city: AiCity, target: ChainTarget, why: string): { view: AiChainStepView[], steps: AiCandidateStep[], missing: boolean } {
  const chain = requirementChain(target, projectedOf(ctx, city))
  const current = levelsOf(ctx, city)
  const view: AiChainStepView[] = chain.map(item => ({
    label: chainItemLabel(item),
    met: false,
    missing: item.kind === 'building'
      ? `niveau ${city.levels[item.code] ?? 0}/${item.level}`
      : `niveau ${ctx.state.technologies[item.code] ?? 0}/${item.level}`,
  }))
  const steps: AiCandidateStep[] = []
  const building = chain.find(item => item.kind === 'building'
    && item.level === (city.projected[item.code] ?? 0) + 1
    && isChainItemStartable(item, current))
  if (building && building.kind === 'building') {
    steps.push(upgradeStep(ctx, city, building.code, building.level, why))
  }
  const technology = chain.find(item => item.kind === 'technology'
    && item.level === (ctx.state.projected_technologies[item.code] ?? 0) + 1
    && isChainItemStartable(item, levelsOf(ctx, researchCity(ctx))))
  if (technology && technology.kind === 'technology') {
    steps.push(researchStep(ctx, technology.code, technology.level, why))
  }
  return {
    view,
    steps,
    missing: chain.length > 0,
  }
}

function plan(code: AiGoalCode, ctx: Ctx, fields: Partial<AiGoalPlan> & { status: AiGoalStatus, reason: string }): AiGoalPlan {
  return {
    code,
    priority: ctx.state.profile.priorities[code],
    chain: [],
    steps: [],
    ...fields,
  }
}

const gathererCode = (ctx: Ctx, resource: 'plastic' | 'mushroom'): TroopCode | null => resource === 'mushroom' ? ctx.roster.cultivator : ctx.roster.salvager

function gatherersAt(ctx: Ctx, outpost: AiOutpost): number {
  const incoming = outpost.incoming
  return countOf(outpost.troops, ctx.roster.cultivator) + countOf(outpost.troops, ctx.roster.salvager)
    + countOf(incoming, ctx.roster.cultivator) + countOf(incoming, ctx.roster.salvager)
}

/** Haulers of the outpost: on site, coming, or away on a transport that brings them back. */
function carriersAt(ctx: Ctx, outpost: AiOutpost): number {
  return countOf(outpost.troops, ctx.roster.carrier) + countOf(outpost.incoming, ctx.roster.carrier)
    + countOf(ctx.outbound_by_cell.get(key(outpost.cell)) ?? {}, ctx.roster.carrier)
}

function cityHolding(ctx: Ctx, code: TroopCode | null, near: { x: number, y: number }, count = 1): AiCity | null {
  if (!code) {
    return null
  }
  return nearestCity(ctx, near, city => countOf(city.garrison, code) >= count)
}

/** Units of `code` in recruitment in every city: they are on their way. */
function recruitingAnywhere(ctx: Ctx, code: TroopCode | null): number {
  return code ? ctx.state.cities.reduce((sum, city) => sum + countOf(city.recruiting, code), 0) : 0
}

function canRecruit(ctx: Ctx, city: AiCity, code: TroopCode | null): code is TroopCode {
  return code !== null && isTroopUnlocked(code, levelsOf(ctx, city))
}

// ─── Goals ──────────────────────────────────────────────────────────────────────────────────────────────────────────

function defendGoal(ctx: Ctx): AiGoalPlan {
  const { state } = ctx
  const attacks = state.incoming.filter(attack => attack.target_kind !== 'field').sort((left, right) => left.arrive_at - right.arrive_at)
  // Slice 068 §12.1: own attacks that now lose go home, leftover `hold` posts come back.
  const field_steps = [
    ...losingAttackRedirects(ctx),
    ...leftoverPostReturns(ctx),
  ]
  if (attacks.length === 0) {
    return field_steps.length > 0
      ? plan(AiGoalCode.DEFEND, ctx, {
        status: 'active',
        reason: 'troupes sur le terrain',
        steps: field_steps,
      })
      : plan(AiGoalCode.DEFEND, ctx, {
        status: 'done',
        reason: 'aucune menace',
      })
  }
  const steps: AiCandidateStep[] = [ ...field_steps ]
  const reactions: string[] = []
  const incoming_ids = new Set(state.incoming.map(attack => attack.id))
  let open_interceptions = openInterceptions(state.memory, incoming_ids)
  const recalled = new Set<string>()
  const window = Math.max(3 * state.tick_interval_ms, gameHoursMs(0.25))
  for (const attack of attacks) {
    const city = state.cities.find(entry => entry.id === attack.target_id || key(entry.cell) === key(attack.coordinates))
    const outpost = city ? null : state.outposts.find(entry => entry.id === attack.target_id || key(entry.cell) === key(attack.coordinates))
    const location = city ?? outpost
    if (!location) {
      continue
    }
    const garrison_troops = city ? city.garrison : outpost?.troops ?? {}
    const garrison = Object.entries(garrison_troops)
      .filter(([
        , count 
      ]) => (count ?? 0) > 0)
      .map(([
        code,
        count 
      ]) => ({
        code: code as TroopCode,
        count: count ?? 0,
      }))
    const attackers = attack.troops ?? estimateAttackers(ctx, attack.unit_count)
    const time_left = attack.arrive_at - state.now
    let reinforcement: { city: AiCity, troops: AiMoveTroops } | null = null
    for (const other of state.cities) {
      if (other.id === city?.id) {
        continue
      }
      const combat = Object.entries(other.garrison)
        .filter(([
          code,
          count 
        ]) => (count ?? 0) > 0 && TroopService.hasCombatUnit([ code as TroopCode ]))
        .map(([
          code,
          count 
        ]) => ({
          code: code as TroopCode,
          count: count ?? 0,
        }))
      if (combat.length === 0 || travelMs(other.cell, location.cell, combat.map(troop => troop.code)) >= time_left) {
        continue
      }
      reinforcement = {
        city: other,
        troops: combat,
      }
      break
    }
    const refuge = nearestCity(ctx, location.cell, other => other.id !== city?.id)
      ?? state.outposts.find(other => other.id !== outpost?.id) ?? null
    const interception = open_interceptions < AI_MAX_OPEN_INTERCEPTIONS
      ? planDefensiveInterception(ctx, attack, attackers, location.cell)
      : null
    const recall = city ? recallCandidate(ctx, city, time_left, recalled) : null
    const reaction = reactToAttack({
      attackers,
      garrison,
      defenses: city
        ? Object.entries(city.defense.counts).map(([
          code,
          count 
        ]) => ({
          code: code as DefenseCode,
          count: count ?? 0,
        }))
        : [],
      target_kind: city ? 'city' : 'outpost',
      faction_code: state.player.faction_code,
      reinforcement: reinforcement?.troops ?? null,
      can_evacuate: garrison.length > 0 && refuge !== null,
      can_intercept: interception !== null,
      recall: recall ? Object.entries(recall.troops).map(([
        code,
        count,
      ]) => ({
        code: code as TroopCode,
        count: count ?? 0,
      })) : null,
    })
    reactions.push(`${city ? city.name : 'avant-poste'} : ${REACTION_LABEL[reaction]}`)
    if (reaction === 'hold' && city && !city.defense.building && (city.levels[BuildingCode.CITY_WALL] ?? 0) >= 1) {
      const build = planSystemDefenseBuild({
        capacity: city.defense.capacity,
        queued_points: city.defense.queued_points,
        defenses: Object.entries(city.defense.counts).map(([
          code,
          count 
        ]) => ({
          code: code as DefenseCode,
          count: count ?? 0,
        })),
        fill_ratio: 1,
        attacked_recently: true,
        levels: levelsOf(ctx, city),
        stock: city.stock,
        unit_costs: city.defense.unit_costs,
      })
      if (build) {
        const duration = PricingService.getDefenseCost({
          code: build.code,
          count: build.count,
          city_wall_level: city.levels[BuildingCode.CITY_WALL] ?? 0,
        }).duration * 1000
        if (duration < time_left) {
          steps.push(defenseStep(ctx, city, build.code, build.count, 'avant l\'attaque'))
        }
      }
    }
    if (reaction === 'intercept' && interception) {
      open_interceptions += 1
      steps.push(interception)
    }
    if (reaction === 'recall' && recall && city) {
      recalled.add(recall.id)
      steps.push({
        step: {
          kind: 'redirect',
          movement_id: recall.id,
          destination: coordinatesOf(city.cell),
          action: 'base',
        },
        queue: { kind: 'instant' },
        label: `rappel vers ${city.name}`,
      })
    }
    if (reaction === 'reinforce' && reinforcement) {
      steps.push(moveStep({
        kind: 'base',
        purpose: 'reinforce',
        origin_cell: reinforcement.city.cell,
        destination: location.cell,
        troops: reinforcement.troops,
        label: `renfort ${reinforcement.city.name} → ${city ? city.name : 'avant-poste'}`,
      }))
    }
    if (reaction === 'evacuate' && refuge && time_left <= window) {
      steps.push(moveStep({
        kind: 'base',
        purpose: 'evacuate',
        origin_cell: location.cell,
        destination: refuge.cell,
        troops: garrison,
        label: `évacuation ${city ? city.name : 'avant-poste'}`,
      }))
    }
  }
  return plan(AiGoalCode.DEFEND, ctx, {
    status: 'active',
    reason: reactions.join(' · ') || 'menace détectée',
    steps,
  })
}

const REACTION_LABEL = {
  hold: 'tenir',
  intercept: 'intercepter',
  recall: 'rappeler une attaque',
  reinforce: 'renforcer',
  evacuate: 'évacuer',
  accept: 'perte acceptée',
} as const

/** Unknown composition: the reported unit count (or 20) of the AI's own first combat unit. */
/**
 * Slice 068 §12.1: an interception of `attack` from the own city or outpost nearest to its target, with the idle
 * combat units that may leave (the origin still holds against the strongest threat of 7 days). Only for attacks whose
 * path is shown (Détection ≥ 2), never a horde, at most once per 15 game minutes per attack.
 */
function planDefensiveInterception(ctx: Ctx, attack: AiState['incoming'][number], attackers: AiMoveTroops, target: { x: number, y: number }): AiCandidateStep | null {
  const { state } = ctx
  if (attack.is_horde || !attack.path || !mayEvaluateInterception({
    memory: state.memory,
    movement_id: attack.id,
    now: state.now,
  })) {
    return null
  }
  const threat = strongestThreatValue(ctx)
  const origins = [
    ...state.cities.map(city => ({
      cell: city.cell,
      troops: city.garrison,
      name: city.name,
    })),
    ...state.outposts.map(outpost => ({
      cell: outpost.cell,
      troops: outpost.troops,
      name: 'avant-poste',
    })),
  ]
    .map(origin => ({
      ...origin,
      interceptor: spareTroops({
        combat: combatTroopsOf(origin.troops),
        strongest_threat_value: threat,
      }),
    }))
    .filter(origin => origin.interceptor.length > 0)
    .sort((left, right) => distance(left.cell, target) - distance(right.cell, target))
  const origin = origins[0]
  if (!origin) {
    return null
  }
  const strategy = interceptionStrategy({
    interceptor: origin.interceptor,
    attackers,
    margin: state.profile.intercept_margin,
  })
  if (!strategy) {
    return null
  }
  return {
    step: {
      kind: 'intercept',
      origin: coordinatesOf(origin.cell),
      target_movement_id: attack.id,
      troops: origin.interceptor,
      strategy,
    },
    queue: { kind: 'movement' },
    uses_troops: {
      cell_id: origin.cell.id,
      troops: origin.interceptor,
    },
    label: `interception depuis ${origin.name}`,
  }
}

/** Slice 068 §12.1: an own attack or raid that left `city` and gets back (regrouping included) before `time_left`. */
function recallCandidate(ctx: Ctx, city: AiCity, time_left: number, recalled: ReadonlySet<string>): AiState['movements'][number] | null {
  const regroup = scaleGameDurationMs(REDIRECT_REGROUP_MS)
  return ctx.state.movements.find(movement => movement.action === MovementAction.ATTACK
    && !movement.is_return
    && !recalled.has(movement.id)
    && movement.current !== null
    && key(movement.origin) === key(city.cell)
    && regroup + travelMs(movement.current, city.cell, Object.keys(movement.troops) as TroopCode[]) < time_left) ?? null
}

/**
 * Slice 068 §12.1: an own attack in flight whose target got a spy report newer than its departure is simulated again;
 * when it now loses, it goes home (a `base` to the nearest own city).
 */
function losingAttackRedirects(ctx: Ctx): AiCandidateStep[] {
  const { state } = ctx
  const steps: AiCandidateStep[] = []
  for (const movement of state.movements) {
    if (movement.action !== MovementAction.ATTACK || movement.is_return || !movement.current) {
      continue
    }
    const target = state.settlements.find(settlement => key(settlement.coordinates) === key(movement.destination))
    if (!target?.intel || target.intel.recorded_at <= movement.started_at) {
      continue
    }
    const attackers = Object.entries(movement.troops).map(([
      code,
      count,
    ]) => ({
      code: code as TroopCode,
      count: count ?? 0,
    })).filter(troop => troop.count > 0)
    const defender_stacks = [
      ...target.intel.troops.filter(troop => troop.count > 0),
      ...(target.kind === 'city' && target.intel.defenses
        ? target.intel.defenses.filter(defense => defense.count > 0).map(defense => ({
          kind: 'defense' as const,
          code: defense.code,
          count: defense.count,
        }))
        : []),
    ]
    if (attackers.length === 0 || winningStrategy({
      attackers,
      defender_stacks,
      defender_modifiers: simulatedDefenderModifiers({
        target_kind: target.kind === 'city' ? BattleTargetKind.CITY : BattleTargetKind.OUTPOST,
        defender_faction_code: target.faction_code,
      }),
    }) !== null) {
      continue
    }
    const home = nearestCity(ctx, movement.current)
    if (!home) {
      continue
    }
    steps.push({
      step: {
        kind: 'redirect',
        movement_id: movement.id,
        destination: coordinatesOf(home.cell),
        action: 'base',
      },
      queue: { kind: 'instant' },
      label: `retour de l'attaque vers ${home.name} (renseignement récent)`,
    })
  }
  return steps
}

/** Slice 068 §12.1: the AI's `hold` posts go home at the next tick; its ambush posts are left to expire. */
function leftoverPostReturns(ctx: Ctx): AiCandidateStep[] {
  return ctx.state.posts
    .filter(post => post.stance === 'hold')
    .map(post => ({
      step: {
        kind: 'post_return' as const,
        post_id: post.id,
      },
      queue: { kind: 'instant' as const },
      label: `rentrer depuis (${post.coordinates.x}, ${post.coordinates.y})`,
    }))
}

/**
 * Slice 068 §12.1: an ambush on the approach route of an attacker of 7 days with enough attacks, once the army goal is
 * done and no threat is pending; one ambush post per AI, evaluated at most once per game hour.
 */
function ambushGoal(ctx: Ctx, army_done: boolean): AiGoalPlan {
  const { state } = ctx
  const last = state.memory.last_ambush_check_at
  if (last !== null && state.now - last < gameHoursMs(AI_AMBUSH_EVALUATION_HOURS)) {
    return plan(AiGoalCode.AMBUSH, ctx, {
      status: 'done',
      reason: AMBUSH_CADENCE_REASON,
    })
  }
  if (!army_done || state.incoming.length > 0) {
    return plan(AiGoalCode.AMBUSH, ctx, {
      status: 'done',
      reason: state.incoming.length > 0 ? 'menace en cours' : 'armée pas prête',
    })
  }
  if (state.posts.some(post => post.stance === 'ambush') || state.movements.some(movement => movement.action === MovementAction.AMBUSH)) {
    return plan(AiGoalCode.AMBUSH, ctx, {
      status: 'done',
      reason: 'embuscade déjà en place',
    })
  }
  const since = state.now - gameHoursMs(24 * 7)
  const attacker = state.memory.attackers
    .filter(entry => entry.last_at >= since && entry.attacks >= state.profile.ambush_min_attacks)
    .sort((left, right) => right.attacks - left.attacks)
    .find(entry => state.memory.approach_routes.some(route => route.attacker_player_id === entry.player_id))
  const route = attacker
    ? [ ...state.memory.approach_routes ]
      .filter(entry => entry.attacker_player_id === attacker.player_id)
      .sort((left, right) => right.at - left.at)[0]
    : null
  if (!attacker || !route) {
    return plan(AiGoalCode.AMBUSH, ctx, {
      status: 'done',
      reason: 'aucun itinéraire d\'attaque connu',
    })
  }
  const occupied = new Set([
    ...state.known_cells.filter(cell => cell.occupied).map(cell => key(cell)),
    ...state.cities.map(city => key(city.cell)),
    ...state.outposts.map(outpost => key(outpost.cell)),
    ...state.settlements.map(settlement => key(settlement.coordinates)),
  ])
  const cell = ambushCell({
    route: decodePath(route.path),
    target: route.target,
    isFree: candidate => !occupied.has(key(candidate)),
  })
  const city = nearestCity(ctx, route.target)
  const party = city
    ? ambushParty({
      combat: combatTroopsOf(city.garrison),
      share: state.profile.ambush_army_share,
      strongest_threat_value: strongestThreatValue(ctx),
    })
    : []
  if (!cell || !city || party.length === 0) {
    return plan(AiGoalCode.AMBUSH, ctx, {
      status: 'done',
      reason: !cell ? 'aucune case libre sur l\'itinéraire' : 'pas de troupes disponibles',
    })
  }
  return plan(AiGoalCode.AMBUSH, ctx, {
    status: 'active',
    reason: `embuscade contre ${attacker.name}`,
    steps: [
      {
        step: {
          kind: 'ambush',
          origin: coordinatesOf(city.cell),
          destination: cell,
          troops: party,
          strategy: CombatStrategy.HOLD_THE_LINE,
        },
        queue: { kind: 'movement' },
        uses_troops: {
          cell_id: city.cell.id,
          troops: party,
        },
        label: `embuscade en (${cell.x}, ${cell.y})`,
      },
    ],
  })
}

function estimateAttackers(ctx: Ctx, unit_count: number | null): AiMoveTroops {
  const code = ctx.roster.combat[0]
  return code
    ? [
      {
        code,
        count: unit_count ?? 20,
      },
    ]
    : []
}

function defenseStep(ctx: Ctx, city: AiCity, defense: DefenseCode, count: number, why: string): AiCandidateStep {
  return {
    step: {
      kind: 'defense',
      city_id: city.id,
      defense,
      count,
    },
    queue: {
      kind: 'defense',
      city_id: city.id,
    },
    pay_city_id: city.id,
    cost: PricingService.getDefenseCost({
      code: defense,
      count,
      city_wall_level: city.levels[BuildingCode.CITY_WALL] ?? 0,
    }).resource,
    label: `${count} × [d:${defense}] · ${city.name} (${why})`,
  }
}

/**
 * Slice 074: a full city (no room left) whose pacing still asks for building levels queues its next Agrandissement
 * level, once its requirement is met and while none is already running or queued.
 */
function extensionStep(ctx: Ctx, city: AiCity): AiCandidateStep | null {
  if (ctx.ahead || city.room > 0) {
    return null
  }
  const level = city.levels[BuildingCode.CITY_EXTENSION] ?? 0
  if ((city.projected[BuildingCode.CITY_EXTENSION] ?? 0) > level) {
    return null
  }
  const startable = isChainItemStartable({
    kind: 'building',
    code: BuildingCode.CITY_EXTENSION,
    level: level + 1,
  }, levelsOf(ctx, city))
  return startable ? upgradeStep(ctx, city, BuildingCode.CITY_EXTENSION, level + 1, 'agrandissement') : null
}

function coreEconomyGoal(ctx: Ctx): AiGoalPlan {
  const { state } = ctx
  const steps: AiCandidateStep[] = []
  const reasons: string[] = []
  // Slice 077 §6: a Réfectoire where the largest garrison sits, weighed like a producer under deficit.
  const refectory_city = refectoryCity(state)
  const refectory_weight = refectoryWeight(state.upkeep)
  for (const city of state.cities) {
    // A full city cannot take a building level: it extends itself instead (slice 074).
    const extension = extensionStep(ctx, city)
    if (extension) {
      steps.push(extension)
      reasons.push(`${city.name} : agrandissement`)
      continue
    }
    if (city.id === refectory_city?.id && refectory_weight >= ctx.deficits.weights.mushroom) {
      const refectory = chainSteps(ctx, city, {
        kind: 'building',
        code: BuildingCode.REFECTORY,
        level: (city.projected[BuildingCode.REFECTORY] ?? 0) + 1,
      }, 'entretien').steps
      if (refectory.length > 0) {
        steps.push(...refectory)
        reasons.push(`${city.name} : entretien`)
        continue
      }
    }
    const upgrade = pickEconomyUpgrade({
      city,
      state,
      deficits: ctx.deficits,
      ahead: ctx.ahead,
    })
    if (upgrade) {
      steps.push(upgradeStep(ctx, city, upgrade.building, upgrade.level, upgrade.reason))
      reasons.push(`${city.name} : ${upgrade.reason}`)
    }
  }
  // Movement cap saturated for 3 ticks (028): a command center level.
  if (state.memory.movement_saturated_ticks >= 3) {
    const city = ctx.capital
    steps.push(upgradeStep(ctx, city, BuildingCode.COMMAND_CENTER, (city.projected[BuildingCode.COMMAND_CENTER] ?? 0) + 1, 'mouvements saturés'))
  }
  const research = aiResearchOrder(SYSTEM_ECONOMY_RESEARCH, state.upkeep).find(entry => (state.projected_technologies[entry.technology] ?? 0) < entry.level)
  let chain: AiChainStepView[] = []
  if (research && !ctx.ahead) {
    const result = chainSteps(ctx, researchCity(ctx), {
      kind: 'technology',
      code: research.technology,
      level: research.level,
    }, 'économie')
    chain = result.view
    steps.push(...result.steps)
  }
  // More outposts wanted than the cap allows: Expansion des avant-postes.
  if (state.outposts.length >= state.outpost_limit && state.pacing.outposts >= state.outpost_limit) {
    const level = (state.projected_technologies[TechnologyCode.OUTPOST_EXPANSION] ?? 0) + 1
    steps.push(...chainSteps(ctx, researchCity(ctx), {
      kind: 'technology',
      code: TechnologyCode.OUTPOST_EXPANSION,
      level,
    }, 'plafond d\'avant-postes').steps)
  }
  return plan(AiGoalCode.CORE_ECONOMY, ctx, {
    status: steps.length > 0 ? 'active' : 'done',
    reason: reasons.join(' · ') || (ctx.ahead ? 'objectif de rythme atteint' : 'économie équilibrée'),
    chain,
    steps,
  })
}

function unlockGatherersGoal(ctx: Ctx): AiGoalPlan {
  if (ctx.gatherers_unlocked || !ctx.roster.cultivator) {
    return plan(AiGoalCode.UNLOCK_GATHERERS, ctx, {
      status: 'done',
      reason: 'collecteurs disponibles',
    })
  }
  const result = chainSteps(ctx, ctx.capital, {
    kind: 'troop',
    code: ctx.roster.cultivator,
  }, 'collecteurs')
  return plan(AiGoalCode.UNLOCK_GATHERERS, ctx, {
    status: result.steps.length > 0 ? 'active' : 'blocked',
    reason: `[u:${ctx.roster.cultivator}] verrouillé`,
    chain: result.view,
    steps: result.steps,
  })
}

function staffOutpostsGoal(ctx: Ctx): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  const steps: AiCandidateStep[] = []
  const recruit_needs = new Map<TroopCode, { city: AiCity, count: number }>()
  let lacking = 0
  let chain: AiChainStepView[] = []
  const reach = state.outposts.filter(outpost => outpost.type === OutpostType.PERMANENT && outpost.steps <= SYSTEM_REACH_STEPS)
  for (const outpost of reach) {
    const wanted: TroopCode[] = []
    if (gatherersAt(ctx, outpost) === 0) {
      const code = gathererCode(ctx, bestGatherResource(outpost.cell, ctx.deficits))
      if (code) {
        wanted.push(code)
      }
    }
    if (carriersAt(ctx, outpost) === 0 && roster.carrier) {
      wanted.push(roster.carrier)
    }
    for (const code of wanted) {
      lacking += 1
      const source = cityHolding(ctx, code, outpost.cell)
      if (source) {
        steps.push(moveStep({
          kind: 'base',
          purpose: 'staff',
          origin_cell: source.cell,
          destination: outpost.cell,
          troops: [
            {
              code,
              count: 1,
            },
          ],
          label: `[u:${code}] → avant-poste (${outpost.cell.x}, ${outpost.cell.y})`,
        }))
        continue
      }
      const city = nearestCity(ctx, outpost.cell, candidate => canRecruit(ctx, candidate, code))
      if (city) {
        const need = recruit_needs.get(code)
        recruit_needs.set(code, {
          city: need?.city ?? city,
          count: (need?.count ?? 0) + 1,
        })
      }
    }
  }
  for (const [
    code,
    need,
  ] of recruit_needs) {
    const count = Math.min(4, need.count - recruitingAnywhere(ctx, code))
    if (count > 0) {
      steps.push(recruitStep(ctx, need.city, code, count, 'équipage'))
    }
  }
  // Haulers locked: raise the cloning factory toward them.
  if (roster.carrier && !ctx.carriers_unlocked && reach.length > 0) {
    const result = chainSteps(ctx, ctx.capital, {
      kind: 'troop',
      code: roster.carrier,
    }, 'transporteurs')
    chain = result.view
    steps.push(...result.steps)
  }
  // Full outposts are emptied toward the city with the most room.
  for (const outpost of state.outposts) {
    const carriers = countOf(outpost.troops, roster.carrier)
    if (!roster.carrier || carriers < 1) {
      continue
    }
    const full = outpost.stock.plastic >= outpost.capacity.plastic * SYSTEM_OUTPOST_TRANSPORT_FILL_RATIO
      || outpost.stock.mushroom >= outpost.capacity.mushroom * SYSTEM_OUTPOST_TRANSPORT_FILL_RATIO
      || outpost.stock.plasma > 0
      || (outpost.steps > SYSTEM_REACH_STEPS && (outpost.stock.plastic + outpost.stock.mushroom) > 0)
    if (!full) {
      continue
    }
    const city = nearestCity(ctx, outpost.cell)
    if (!city) {
      continue
    }
    const capacity = TroopService.getTransportCapacity(roster.carrier) * carriers
    const space = {
      plastic: Math.max(0, city.capacity.plastic - city.stock.plastic),
      mushroom: Math.max(0, city.capacity.mushroom - city.stock.mushroom),
    }
    let room = capacity
    const plasma = Math.min(outpost.stock.plasma, Math.floor(room / 100))
    room -= plasma * 100
    const plastic = Math.min(outpost.stock.plastic, space.plastic, room)
    room -= plastic
    const mushroom = Math.min(outpost.stock.mushroom, space.mushroom, room)
    const resources = {
      plastic: Math.floor(plastic),
      mushroom: Math.floor(mushroom),
      plasma,
      water: 0,
    }
    if (resources.plastic + resources.mushroom + resources.plasma <= 0) {
      continue
    }
    steps.push(moveStep({
      kind: 'transport',
      origin_cell: outpost.cell,
      destination: city.cell,
      troops: [
        {
          code: roster.carrier,
          count: carriers,
        },
      ],
      resources,
      label: `transport (${outpost.cell.x}, ${outpost.cell.y}) → ${city.name}`,
    }))
  }
  return plan(AiGoalCode.STAFF_OUTPOSTS, ctx, {
    status: lacking > 0 || steps.length > 0 ? 'active' : 'done',
    reason: lacking > 0 ? `${lacking} poste(s) à pourvoir` : 'avant-postes équipés',
    chain,
    steps,
  })
}

/** Unexplored passable cells worth scouting: resource potential × path factor, cells already targeted left out. */
function exploreSteps(ctx: Ctx, count: number, filter: (cell: AiKnownCell) => boolean, why: string): AiCandidateStep[] {
  const {
    state, roster 
  } = ctx
  if (!roster.scout || count <= 0) {
    return []
  }
  const targets = state.known_cells
    .filter(cell => !cell.explored && !ctx.exploring.has(key(cell)) && filter(cell))
    .map(cell => ({
      cell,
      score: (cell.plastic + cell.mushroom + cell.solar) * Math.max(0.2, outpostPathFactor(Math.min(cell.steps, SYSTEM_REACH_STEPS))),
    }))
    .sort((left, right) => right.score - left.score)
  const steps: AiCandidateStep[] = []
  const chosen: AiKnownCell[] = []
  for (const target of targets) {
    if (steps.length >= count) {
      break
    }
    // Spread the scouts: each explore reveals the cell and its 4 neighbours.
    if (chosen.some(other => Math.abs(other.x - target.cell.x) + Math.abs(other.y - target.cell.y) <= 2)) {
      continue
    }
    const source = cityHolding(ctx, roster.scout, target.cell)
    if (!source) {
      break
    }
    chosen.push(target.cell)
    steps.push(moveStep({
      kind: 'explore',
      origin_cell: source.cell,
      destination: target.cell,
      troops: [
        {
          code: roster.scout,
          count: 1,
        },
      ],
      label: `exploration (${target.cell.x}, ${target.cell.y}) · ${why}`,
    }))
  }
  return steps
}

/** Scouts kept in each city (exploring, spying): a recruit when the empire has fewer than 3 per city. */
function scoutRecruitSteps(ctx: Ctx): AiCandidateStep[] {
  const {
    state, roster 
  } = ctx
  if (!roster.scout) {
    return []
  }
  const total = state.cities.reduce((sum, city) => sum + countOf(city.garrison, roster.scout), 0)
    + recruitingAnywhere(ctx, roster.scout)
    + state.movements.reduce((sum, movement) => sum + countOf(movement.troops, roster.scout), 0)
  const wanted = SYSTEM_SCOUTS_PER_CITY * state.cities.length
  if (total >= wanted || !canRecruit(ctx, ctx.capital, roster.scout)) {
    return []
  }
  return [ recruitStep(ctx, ctx.capital, roster.scout, wanted - total, 'éclaireurs') ]
}

function expandOutpostsGoal(ctx: Ctx): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  const steps: AiCandidateStep[] = []
  const reserved = state.memory.reserved_city_site
  // Claims arrive as temporary outposts: made permanent unless they hold a founder (city site).
  for (const outpost of state.outposts) {
    if (outpost.type !== OutpostType.TEMPORARY || countOf(outpost.troops, roster.founder) > 0) {
      continue
    }
    if (reserved && reserved.x === outpost.cell.x && reserved.y === outpost.cell.y) {
      continue
    }
    // Slice 065: a camp on land claimed by someone else stays a camp.
    if (outpost.claimed_by_other) {
      continue
    }
    if (gatherersAt(ctx, outpost) === 0) {
      continue
    }
    steps.push({
      step: {
        kind: 'make_permanent',
        outpost_id: outpost.id,
      },
      queue: { kind: 'instant' },
      label: `avant-poste permanent (${outpost.cell.x}, ${outpost.cell.y})`,
    })
  }
  const claims_in_flight = state.movements.filter(movement => movement.action === MovementAction.BASE
    && !movement.is_return
    && !state.cities.some(city => key(city.cell) === key(movement.destination))
    && !state.outposts.some(outpost => key(outpost.cell) === key(movement.destination))
    && countOf(movement.troops, roster.founder) === 0).length
  const current = state.outposts.length + claims_in_flight
  const target = state.pacing.outposts
  if (current >= target || state.outposts.length >= state.outpost_limit) {
    return plan(AiGoalCode.EXPAND_OUTPOSTS, ctx, {
      status: steps.length > 0 ? 'active' : 'done',
      reason: `${current}/${target} avant-postes`,
      steps,
    })
  }
  const need = Math.min(target - current, state.outpost_limit - state.outposts.length)
  const blocked = [
    ...state.memory.failed_base_cells,
    ...state.memory.abandoned.filter(entry => state.now - entry.at < gameHoursMs(48)),
  ]
  const candidates = rankOutpostCandidates({
    cells: state.known_cells,
    deficits: ctx.deficits,
    blocked,
    reserved_site: reserved,
    targeted: ctx.targeted,
  }).filter(candidate => ![ ...ctx.targeted ].some(target_key => {
    const [
      x,
      y,
    ] = target_key.split(',').map(Number)
    return Math.max(Math.abs(x - candidate.cell.x), Math.abs(y - candidate.cell.y)) <= 1
  }))
  const chosen = spreadCandidates(candidates, need)
  const recruit_needs = new Map<TroopCode, { city: AiCity, count: number }>()
  let reason = `${current}/${target} avant-postes`
  for (const candidate of chosen) {
    const code = gathererCode(ctx, candidate.resource)
    if (!code) {
      continue
    }
    const source = cityHolding(ctx, code, candidate.cell)
    if (!source) {
      const city = nearestCity(ctx, candidate.cell, entry => canRecruit(ctx, entry, code))
      if (city) {
        const entry = recruit_needs.get(code)
        recruit_needs.set(code, {
          city: entry?.city ?? city,
          count: (entry?.count ?? 0) + 1,
        })
      } else {
        reason = `${reason} · collecteurs verrouillés`
      }
      continue
    }
    const troops: AiMoveTroops = [
      {
        code,
        count: 1,
      },
    ]
    if (roster.carrier && countOf(source.garrison, roster.carrier) >= 2) {
      troops.push({
        code: roster.carrier,
        count: 1,
      })
    }
    steps.push(moveStep({
      kind: 'base',
      purpose: 'claim',
      origin_cell: source.cell,
      destination: candidate.cell,
      troops,
      label: `avant-poste (${candidate.cell.x}, ${candidate.cell.y}) [${candidate.cell.terrain}] score ${candidate.score.toFixed(2)}`,
    }))
  }
  for (const [
    code,
    entry,
  ] of recruit_needs) {
    const count = Math.min(4, entry.count - recruitingAnywhere(ctx, code))
    if (count > 0) {
      steps.push(recruitStep(ctx, entry.city, code, count, 'nouveaux avant-postes'))
    }
  }
  if (candidates.length < need + 3) {
    steps.push(...scoutRecruitSteps(ctx))
    steps.push(...exploreSteps(ctx, 2, cell => cell.steps <= SYSTEM_REACH_STEPS, 'avant-postes'))
  }
  if (chosen.length === 0) {
    reason = `${reason} · aucun emplacement connu`
  }
  return plan(AiGoalCode.EXPAND_OUTPOSTS, ctx, {
    status: steps.length > 0 ? 'active' : 'blocked',
    reason,
    steps,
  })
}

function pruneOutpostsGoal(ctx: Ctx): AiGoalPlan {
  const { state } = ctx
  // A captured outpost out of reach is given up once emptied (raids, slice 058 §6).
  const far = state.outposts.find(outpost => outpost.steps > SYSTEM_REACH_STEPS
    && outpost.stock.plastic + outpost.stock.mushroom + outpost.stock.plasma < 100
    && countOf(outpost.incoming, ctx.roster.carrier) === 0)
  const best = rankOutpostCandidates({
    cells: state.known_cells,
    deficits: ctx.deficits,
    blocked: state.memory.failed_base_cells,
    reserved_site: state.memory.reserved_city_site,
    targeted: ctx.targeted,
  })[0]
  const decision = far
    ? {
      outpost_id: far.id,
      reason: 'hors de portée',
    }
    : pickOutpostToAbandon({
      outposts: state.outposts.filter(outpost => outpost.type === OutpostType.PERMANENT),
      deficits: ctx.deficits,
      best_candidate_score: best?.score ?? null,
      at_outpost_target: state.outposts.length >= state.pacing.outposts,
      without_gatherer_since: state.memory.outpost_without_gatherer_since,
      gatherer_count: outpost => gatherersAt(ctx, outpost),
      now: state.now,
    })
  if (!decision) {
    return plan(AiGoalCode.PRUNE_OUTPOSTS, ctx, {
      status: 'done',
      reason: 'aucun avant-poste à abandonner',
    })
  }
  const outpost = state.outposts.find(entry => entry.id === decision.outpost_id)
  return plan(AiGoalCode.PRUNE_OUTPOSTS, ctx, {
    status: 'active',
    reason: decision.reason,
    steps: [
      {
        step: {
          kind: 'abandon',
          outpost_id: decision.outpost_id,
          reason: decision.reason,
          at: coordinatesOf(outpost?.cell ?? {
            x: 0,
            y: 0 
          }),
        },
        queue: { kind: 'instant' },
        label: `abandon (${outpost?.cell.x}, ${outpost?.cell.y}) : ${decision.reason}`,
      },
    ],
  })
}

/** The site for the next city: the reserved one while it stays a candidate, otherwise the best explored one. */
export function chooseCitySite(state: AiState, deficits: AiDeficits): AiKnownCell | null {
  const reserved = state.memory.reserved_city_site
  if (reserved) {
    const cell = state.known_cells.find(entry => entry.x === reserved.x && entry.y === reserved.y)
    if (cell && isCitySiteCandidate(cell)) {
      return cell
    }
  }
  return pickCitySite(state.known_cells, deficits)?.cell ?? null
}

function foundCityGoal(ctx: Ctx): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  const founders_moving = state.movements.filter(movement => movement.action === MovementAction.BASE && countOf(movement.troops, roster.founder) > 0).length
  const gap = state.pacing.cities - state.cities.length
  const priority = state.profile.priorities[AiGoalCode.FOUND_CITY] + 5 * Math.max(0, gap)
  const steps: AiCandidateStep[] = []
  // A camp with a founder on a livable cell: found the city.
  for (const outpost of state.outposts) {
    if (outpost.type === OutpostType.TEMPORARY && countOf(outpost.troops, roster.founder) > 0 && state.cities.length < state.city_limit) {
      steps.push({
        step: {
          kind: 'settle',
          outpost_id: outpost.id,
        },
        queue: { kind: 'instant' },
        label: `fondation (${outpost.cell.x}, ${outpost.cell.y})`,
      })
    }
  }
  if (gap <= 0 || state.cities.length >= state.city_limit) {
    return plan(AiGoalCode.FOUND_CITY, ctx, {
      priority,
      status: steps.length > 0 ? 'active' : 'done',
      reason: `${state.cities.length}/${state.pacing.cities} villes`,
      steps,
    })
  }
  if (founders_moving > 0 || steps.length > 0) {
    return plan(AiGoalCode.FOUND_CITY, ctx, {
      priority,
      status: 'active',
      reason: 'fondateur en route',
      steps,
    })
  }
  const site = chooseCitySite(state, ctx.deficits)
  if (!roster.founder) {
    return plan(AiGoalCode.FOUND_CITY, ctx, {
      priority,
      status: 'blocked',
      reason: 'aucun fondateur dans la faction',
    })
  }
  // Scouting for a site runs alongside the chain: the founder is prepared while the site is searched.
  const scouting = site
    ? []
    : [
      ...scoutRecruitSteps(ctx),
      ...exploreSteps(ctx, 2, cell => cell.steps >= SYSTEM_CITY_SITE_MIN_STEPS - 2 && cell.steps <= SYSTEM_CITY_SITE_MAX_STEPS, 'site de ville'),
    ]
  const chain_result = chainSteps(ctx, ctx.capital, {
    kind: 'troop',
    code: roster.founder,
  }, 'fondateur')
  const site_label = site ? `site (${site.x}, ${site.y})` : 'aucun site de ville exploré'
  const founder_city = cityHolding(ctx, roster.founder, site ?? ctx.capital.cell)
  const idle_combat = state.cities.reduce((sum, city) => sum + combatUnitCount(city.garrison), 0)
  const escort_size = escortSize(idle_combat)
  if (founder_city) {
    const escort = pickEscort(founder_city.garrison, escort_size)
    if (escort && site) {
      return plan(AiGoalCode.FOUND_CITY, ctx, {
        priority,
        status: 'active',
        reason: `fondateur prêt, escorte ${escort_size} · ${site_label}`,
        steps: [
          moveStep({
            kind: 'base',
            purpose: 'found',
            origin_cell: founder_city.cell,
            destination: site,
            troops: [
              {
                code: roster.founder,
                count: 1,
              },
              ...escort,
            ],
            label: `fondateur + escorte → ${site_label}`,
          }),
        ],
      })
    }
    if (escort) {
      return plan(AiGoalCode.FOUND_CITY, ctx, {
        priority,
        status: 'blocked',
        reason: `fondateur et escorte prêts · ${site_label}`,
        steps: scouting,
      })
    }
    return plan(AiGoalCode.FOUND_CITY, ctx, {
      priority,
      status: 'active',
      reason: `escorte de ${escort_size} unités à former · ${site_label}`,
      chain: [
        {
          label: `escorte ${escort_size}`,
          met: false,
          missing: `${combatUnitCount(founder_city.garrison)}/${escort_size}`,
        },
      ],
      steps: [
        ...escortSteps(ctx, founder_city, escort_size - combatUnitCount(founder_city.garrison) - combatUnitCount(founder_city.recruiting)),
        ...scouting,
      ],
    })
  }
  if (chain_result.missing) {
    return plan(AiGoalCode.FOUND_CITY, ctx, {
      priority,
      status: 'active',
      reason: `[u:${roster.founder}] verrouillé · ${site_label}`,
      chain: chain_result.view,
      steps: [
        ...chain_result.steps,
        ...scouting,
      ],
    })
  }
  if (recruitingAnywhere(ctx, roster.founder) > 0) {
    return plan(AiGoalCode.FOUND_CITY, ctx, {
      priority,
      status: 'active',
      reason: `fondateur en formation · ${site_label}`,
      steps: scouting,
    })
  }
  const recruit = recruitStep(ctx, ctx.capital, roster.founder, 1, 'nouvelle ville')
  return plan(AiGoalCode.FOUND_CITY, ctx, {
    priority,
    status: 'active',
    reason: `fondateur à former · ${site_label}`,
    chain: [
      {
        label: `1 × [u:${roster.founder}]`,
        met: false,
        missing: 'à former',
      },
    ],
    steps: [
      recruit,
      ...scouting,
    ],
  })
}

/** Combat units for an escort: the next unlocked unit in the city, or the chain toward the first combat unit. */
function escortSteps(ctx: Ctx, city: AiCity, missing: number): AiCandidateStep[] {
  const code = pickCombatUnit({
    combat_roster: ctx.roster.combat,
    levels: levelsOf(ctx, city),
    army: city.garrison,
  })
  if (code) {
    return [ recruitStep(ctx, city, code, Math.max(1, missing), 'escorte') ]
  }
  const first = ctx.roster.combat[0]
  return first
    ? chainSteps(ctx, ctx.capital, {
      kind: 'troop',
      code: first,
    }, 'escorte').steps
    : []
}

function growCityGoal(ctx: Ctx): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  const growing = state.cities.filter(city => isGrowingCity(city, state.now))
  if (growing.length === 0) {
    return plan(AiGoalCode.GROW_CITY, ctx, {
      status: 'done',
      reason: 'aucune ville nouvelle',
    })
  }
  const steps: AiCandidateStep[] = []
  const chain: AiChainStepView[] = []
  for (const city of growing) {
    const item = nextBuildOrderItem(city)
    if (!item) {
      continue
    }
    chain.push({
      label: `${city.name} : [b:${item.building}] ${item.level}`,
      met: false,
      missing: `niveau ${city.projected[item.building] ?? 0}/${item.level}`,
    })
    const step = upgradeStep(ctx, city, item.building, (city.projected[item.building] ?? 0) + 1, 'ordre de construction')
    steps.push(step)
    // Short of resources: haulers from the capital.
    const cost = step.cost ?? ZERO
    if (!canAfford(city.stock, cost) && roster.carrier && city.id !== ctx.capital.id) {
      const carriers = countOf(ctx.capital.garrison, roster.carrier)
      if (carriers >= 2) {
        const capacity = TroopService.getTransportCapacity(roster.carrier) * (carriers - 1)
        const plastic = Math.min(Math.max(0, cost.plastic - city.stock.plastic) * 1.2, ctx.capital.stock.plastic * 0.3, capacity)
        const mushroom = Math.min(Math.max(0, cost.mushroom - city.stock.mushroom) * 1.2, ctx.capital.stock.mushroom * 0.3, capacity - plastic)
        const resources = {
          plastic: Math.floor(plastic),
          mushroom: Math.floor(Math.max(0, mushroom)),
          plasma: 0,
          water: 0,
        }
        if (resources.plastic + resources.mushroom > 0) {
          const count = Math.min(carriers - 1, Math.ceil((resources.plastic + resources.mushroom) / TroopService.getTransportCapacity(roster.carrier)))
          steps.push(moveStep({
            kind: 'transport',
            origin_cell: ctx.capital.cell,
            destination: city.cell,
            troops: [
              {
                code: roster.carrier,
                count,
              },
            ],
            resources,
            label: `ravitaillement ${ctx.capital.name} → ${city.name}`,
          }))
        }
      }
    }
  }
  return plan(AiGoalCode.GROW_CITY, ctx, {
    status: steps.length > 0 ? 'active' : 'done',
    reason: steps.length > 0 ? growing.map(city => city.name).join(', ') : 'ordres de construction terminés',
    chain,
    steps,
  })
}

function plasmaAndWaterGoal(ctx: Ctx): AiGoalPlan {
  const { state } = ctx
  const levels = state.pacing.building_levels
  const purifier_target = levels >= 40 ? Math.min(6, Math.max(1, Math.floor(levels / 30))) : 0
  const inductor_target = levels >= 60 ? Math.min(8, Math.max(1, Math.floor(levels / 25))) : 0
  const city = ctx.capital
  const purifier = city.projected[BuildingCode.WATER_PURIFIER] ?? 0
  const inductor = city.projected[BuildingCode.CENTRAL_INDUCTOR] ?? 0
  if (purifier >= purifier_target && inductor >= inductor_target) {
    return plan(AiGoalCode.PLASMA_AND_WATER, ctx, {
      status: 'done',
      reason: `purificateur ${purifier}/${purifier_target}, inducteur ${inductor}/${inductor_target}`,
    })
  }
  // Water first: it is the trading currency.
  const target: ChainTarget = purifier < purifier_target
    ? {
      kind: 'building',
      code: BuildingCode.WATER_PURIFIER,
      level: purifier + 1,
    }
    : {
      kind: 'building',
      code: BuildingCode.CENTRAL_INDUCTOR,
      level: inductor + 1,
    }
  const result = chainSteps(ctx, city, target, 'plasma et eau')
  return plan(AiGoalCode.PLASMA_AND_WATER, ctx, {
    status: result.steps.length > 0 ? 'active' : 'blocked',
    reason: `purificateur ${purifier}/${purifier_target}, inducteur ${inductor}/${inductor_target}`,
    chain: result.view,
    steps: result.steps,
  })
}

/** Strongest threat of 7 days, as a resource value (memory), or the strongest known army nearby. */
function strongestThreatValue(ctx: Ctx): number {
  return recentThreats(ctx.state.memory.threats, ctx.state.now)
    .filter(threat => !threat.is_horde)
    .reduce((best, threat) => Math.max(best, threat.strength), 0)
}

function fortifyGoal(ctx: Ctx): AiGoalPlan {
  const { state } = ctx
  const threat = strongestThreatValue(ctx)
  const rampart_cost = PricingService.getDefenseCost({
    code: DefenseCode.RAMPART,
    count: 1,
    city_wall_level: 0,
  }).resource
  const value_per_point = RankingService.resourceValue(rampart_cost) / defense_characteristics[DefenseCode.RAMPART].points
  const steps: AiCandidateStep[] = []
  const reasons: string[] = []
  const capital_wall = ctx.capital.levels[BuildingCode.CITY_WALL] ?? 0
  for (const city of state.cities) {
    const factory = city.levels[BuildingCode.CLONING_FACTORY] ?? 0
    const wall = city.projected[BuildingCode.CITY_WALL] ?? 0
    // Capital first (029 rule kept): another city only builds an Enceinte level its capital has.
    const wall_target = factory < 4 ? 0 : Math.min(city.is_capital ? (threat > 0 ? 5 : 3) : capital_wall, 6)
    if (wall < wall_target) {
      steps.push(upgradeStep(ctx, city, BuildingCode.CITY_WALL, wall + 1, threat > 0 ? 'menaces' : 'enceinte'))
    }
    if ((city.levels[BuildingCode.CITY_WALL] ?? 0) < 1 || city.defense.building) {
      continue
    }
    const fill_ratio = defenseFillRatio({
      base_ratio: state.profile.defense_base_ratio,
      capacity: city.defense.capacity,
      strongest_threat_value: threat,
      value_per_point,
    })
    const build = planSystemDefenseBuild({
      capacity: city.defense.capacity,
      queued_points: city.defense.queued_points,
      defenses: Object.entries(city.defense.counts).map(([
        code,
        count 
      ]) => ({
        code: code as DefenseCode,
        count: count ?? 0,
      })),
      fill_ratio,
      attacked_recently: recentThreats(state.memory.threats, state.now).some(entry => entry.target_id === city.id),
      levels: levelsOf(ctx, city),
      stock: city.stock,
      unit_costs: city.defense.unit_costs,
    })
    if (build) {
      steps.push(defenseStep(ctx, city, build.code, build.count, `objectif ${Math.round(fill_ratio * 100)} %`))
      reasons.push(`${city.name} ${Math.round(fill_ratio * 100)} %`)
    }
  }
  return plan(AiGoalCode.FORTIFY, ctx, {
    status: steps.length > 0 ? 'active' : 'done',
    reason: reasons.join(' · ') || (threat > 0 ? 'défenses à l\'objectif' : 'aucune menace récente'),
    steps,
  })
}

/** Every own combat unit, wherever it stands or travels. */
function empireArmy(state: AiState): AiTroops {
  let army: AiTroops = {}
  for (const city of state.cities) {
    army = addTroops(army, city.garrison)
  }
  for (const outpost of state.outposts) {
    army = addTroops(army, outpost.troops)
  }
  for (const movement of state.movements) {
    army = addTroops(army, movement.troops)
  }
  return army
}

function armyGoal(ctx: Ctx): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  const steps: AiCandidateStep[] = []
  // Combat troops left on outposts (evacuations, captures) go back to the nearest city when no threat lasts.
  if (state.incoming.length === 0) {
    for (const outpost of state.outposts) {
      const combat = Object.entries(outpost.troops)
        .filter(([
          code,
          count 
        ]) => (count ?? 0) > 0 && TroopService.hasCombatUnit([ code as TroopCode ]))
        .map(([
          code,
          count 
        ]) => ({
          code: code as TroopCode,
          count: count ?? 0,
        }))
      const city = nearestCity(ctx, outpost.cell)
      if (combat.length > 0 && city) {
        steps.push(moveStep({
          kind: 'base',
          purpose: 'return',
          origin_cell: outpost.cell,
          destination: city.cell,
          troops: combat,
          label: `retour en garnison → ${city.name}`,
        }))
      }
    }
  }
  // Units in recruitment count already, so batches are not repeated while they train.
  const recruiting_power = armyPower(state.cities.flatMap(city => Object.entries(city.recruiting).map(([
    code,
    count 
  ]) => ({
    code: code as TroopCode,
    count: count ?? 0,
  }))))
  // Slice 077 §6: the army stops where its upkeep would pass half the mushroom production; in Shortage it shrinks.
  const affordable = affordableArmyPower(state)
  const target = Math.min(state.pacing.army_power, affordable)
  const capped = affordable < state.pacing.army_power
  steps.push(...disbandSteps(state))
  const gap = target - state.army_power - recruiting_power
  if (recruitBlockedByUpkeep(state.upkeep)) {
    return plan(AiGoalCode.ARMY, ctx, {
      status: steps.length > 0 ? 'active' : 'blocked',
      reason: `entretien (${state.upkeep?.status}) · puissance ${state.army_power}/${state.pacing.army_power}`,
      steps,
    })
  }
  if (gap <= 0) {
    return plan(AiGoalCode.ARMY, ctx, {
      status: steps.length > 0 ? 'active' : 'done',
      reason: capped && state.army_power + recruiting_power < state.pacing.army_power
        ? `entretien · puissance ${state.army_power}/${state.pacing.army_power} (abordable ${affordable})`
        : `puissance ${state.army_power}/${state.pacing.army_power}`,
      steps,
    })
  }
  const army = empireArmy(state)
  let chain: AiChainStepView[] = []
  const unlocked = roster.combat.filter(code => isTroopUnlocked(code, levelsOf(ctx, ctx.capital)))
  if (unlocked.length === 0 && roster.combat[0]) {
    const result = chainSteps(ctx, ctx.capital, {
      kind: 'troop',
      code: roster.combat[0],
    }, 'armée')
    chain = result.view
    steps.push(...result.steps)
  } else if (unlocked.length < 2 && roster.combat[1] && state.army_power >= state.pacing.army_power * 0.3) {
    steps.push(...chainSteps(ctx, ctx.capital, {
      kind: 'troop',
      code: roster.combat[1],
    }, 'armée').steps)
  }
  // Arsenal once the army is half way (Harrow first, slice 027).
  if (state.army_power >= state.pacing.army_power * (state.profile.research_arsenal_first ? 0.2 : 0.5)) {
    const arsenal = [
      TechnologyCode.BALLISTIC_ALLOYS,
      TechnologyCode.ORGANIC_PLATING,
    ].find(code => (state.projected_technologies[code] ?? 0) < 2)
    if (arsenal) {
      steps.push(...chainSteps(ctx, researchCity(ctx), {
        kind: 'technology',
        code: arsenal,
        level: (state.projected_technologies[arsenal] ?? 0) + 1,
      }, 'arsenal').steps.filter(step => step.step.kind === 'research'))
    }
  }
  let gap_units = Math.ceil(gap)
  for (const city of state.cities) {
    if (gap_units <= 0) {
      break
    }
    const code = pickCombatUnit({
      combat_roster: roster.combat,
      levels: levelsOf(ctx, city),
      army,
    })
    if (!code) {
      continue
    }
    const unit = troopUnitCost(city, state, code)
    const unit_power = RankingService.troopValue({
      code,
      count: 1,
    }) / SYSTEM_ARMY_POWER_UNIT_VALUE
    const wanted = Math.max(1, Math.ceil(gap_units / Math.max(0.1, unit_power)))
    const count = affordableUnits({
      plastic: city.stock.plastic * 0.6,
      mushroom: city.stock.mushroom * 0.6,
      plasma: city.stock.plasma,
      water: city.stock.water,
    }, unit, Math.min(wanted, 40))
    if (count < 1) {
      steps.push(recruitStep(ctx, city, code, 1, 'armée'))
      continue
    }
    steps.push(recruitStep(ctx, city, code, count, 'armée'))
    gap_units -= Math.ceil(count * unit_power)
  }
  return plan(AiGoalCode.ARMY, ctx, {
    // Nothing to place while the first combat unit is being unlocked (levels in progress): still active.
    status: steps.length > 0 || (unlocked.length === 0 && chain.length === 0) ? 'active' : 'blocked',
    reason: unlocked.length === 0 && chain.length === 0 && roster.combat[0]
      ? `[u:${roster.combat[0]}] en cours de déblocage · puissance ${state.army_power}/${state.pacing.army_power}`
      : `puissance ${state.army_power}/${state.pacing.army_power}`,
    chain,
    steps,
  })
}

/** Combat units ready in a city: its idle combat units, keeping 30 % home. */
function strikeForce(city: AiCity): AiMoveTroops {
  return Object.entries(city.garrison)
    .filter(([
      code,
      count 
    ]) => (count ?? 0) > 0 && TroopService.hasCombatUnit([ code as TroopCode ]))
    .map(([
      code,
      count 
    ]) => ({
      code: code as TroopCode,
      count: Math.floor((count ?? 0) * 0.7),
    }))
    .filter(troop => troop.count > 0)
}

function attackGoal(ctx: Ctx, code: AiGoalCode.RAID | AiGoalCode.STRIKE_BACK): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  const attackers = new Set(state.memory.attackers
    .filter(attacker => state.now - attacker.last_at < gameHoursMs(24 * 7))
    .map(attacker => attacker.player_id))
  const strike_back = code === AiGoalCode.STRIKE_BACK
  if (strike_back && attackers.size === 0) {
    return plan(code, ctx, {
      status: 'done',
      reason: 'aucun attaquant récent',
    })
  }
  const ash_night = !strike_back && state.ash_night_active && state.profile.joins_ash_night
  const total_units = combatUnitCount(empireArmy(state))
  const ready_cities = state.cities.filter(city => {
    const units = combatUnitCount(city.garrison)
    return units >= Math.max(8, total_units * 0.4) && state.incoming.length === 0
  })
  if (ready_cities.length === 0) {
    return plan(code, ctx, {
      status: 'done',
      reason: 'armée pas prête',
    })
  }
  const recent_raids = state.memory.raids.filter(raid => state.now - raid.at < gameHoursMs(state.profile.raid_cooldown_hours))
  const targets = state.settlements.filter(target => {
    if (target.faction_code === state.player.faction_code || target.distance > SYSTEM_RAID_MAX_DISTANCE) {
      return false
    }
    if (recent_raids.some(raid => raid.x === target.coordinates.x && raid.y === target.coordinates.y)) {
      return false
    }
    const is_attacker = attackers.has(target.player_id)
    if (strike_back !== is_attacker) {
      return false
    }
    if (ash_night && !target.is_human) {
      return false
    }
    // Slice 070: a won city battle no longer takes the city; every AI raids cities (« Piller »).
    return isFairTarget({
      target,
      own_score: state.own_score,
      now: state.now,
      strike_back,
    })
  })
  if (targets.length === 0) {
    return plan(code, ctx, {
      status: 'done',
      reason: 'aucune cible équitable connue',
    })
  }
  const steps: AiCandidateStep[] = []
  let chain: AiChainStepView[] = []
  let best: { candidate: RaidCandidate, city: AiCity, army: AiMoveTroops } | null = null
  let spy_needed: AiKnownSettlement | null = null
  for (const city of ready_cities) {
    const army = strikeForce(city)
    for (const target of targets) {
      if (!ash_night && needsSpyReport(target, state.now)) {
        spy_needed = spy_needed && spy_needed.distance <= target.distance ? spy_needed : target
        continue
      }
      const candidate = scoreRaid({
        target,
        army,
        human_target_score_bonus: state.profile.human_target_score_bonus,
        strike_back,
      })
      if (candidate && (!best || candidate.score > best.candidate.score)) {
        best = {
          candidate,
          city,
          army,
        }
      }
    }
  }
  if (best) {
    const carriers = carriersForLoot({
      loot: best.candidate.loot,
      carrier: roster.carrier,
      available: Math.max(0, countOf(best.city.garrison, roster.carrier) - 1),
    })
    const troops: AiMoveTroops = [
      ...best.army,
      ...(roster.carrier && carriers > 0
        ? [
          {
            code: roster.carrier,
            count: carriers,
          },
        ]
        : []),
    ]
    steps.push({
      step: {
        kind: 'attack',
        origin: coordinatesOf(best.city.cell),
        destination: best.candidate.target.coordinates,
        troops,
        strategy: best.candidate.strategy,
        target_player_id: best.candidate.target.player_id,
        attack_mode: aiAttackMode({
          may_occupy: state.profile.may_occupy,
          target_kind: best.candidate.target.kind,
          full_militia: best.candidate.target.full_militia ?? 0,
          army: best.army,
          carriers,
        }),
      },
      queue: { kind: 'movement' },
      uses_troops: {
        cell_id: best.city.cell.id,
        troops,
      },
      label: `attaque ${best.candidate.target.kind === 'city' ? 'ville' : 'avant-poste'} de ${best.candidate.target.player_name} (${best.candidate.target.coordinates.x}, ${best.candidate.target.coordinates.y})`,
    })
  }
  if (spy_needed && !best) {
    const pending = state.memory.spy_requests.some(request => request.x === spy_needed?.coordinates.x
      && request.y === spy_needed?.coordinates.y
      && state.now - request.at < gameHoursMs(SYSTEM_SPY_REPORT_MAX_AGE_HOURS))
    if ((state.technologies[TechnologyCode.ESPIONAGE] ?? 0) < 1) {
      const result = chainSteps(ctx, researchCity(ctx), {
        kind: 'technology',
        code: TechnologyCode.ESPIONAGE,
        level: 1,
      }, 'espionnage')
      chain = result.view
      steps.push(...result.steps)
    } else if (!pending && roster.scout) {
      const source = cityHolding(ctx, roster.scout, spy_needed.coordinates)
      if (source) {
        steps.push({
          ...moveStep({
            kind: 'spy',
            origin_cell: source.cell,
            destination: spy_needed.coordinates,
            troops: [
              {
                code: roster.scout,
                count: 1,
              },
            ],
            label: `espionnage de ${spy_needed.player_name} (${spy_needed.coordinates.x}, ${spy_needed.coordinates.y})`,
          }),
        })
      } else {
        steps.push(...scoutRecruitSteps(ctx))
      }
    }
  }
  return plan(code, ctx, {
    status: steps.length > 0 ? 'active' : 'blocked',
    reason: best
      ? `cible : ${best.candidate.target.player_name}`
      : spy_needed ? `rapport d'espionnage attendu sur ${spy_needed.player_name}` : 'aucune victoire simulée',
    chain,
    steps,
    ...(ash_night ? { priority: state.profile.priorities[code] + 50 } : {}),
  })
}

function collectWreckageGoal(ctx: Ctx): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  if (!roster.carrier) {
    return plan(AiGoalCode.COLLECT_WRECKAGE, ctx, {
      status: 'done',
      reason: 'aucun transporteur',
    })
  }
  const capacity = TroopService.getTransportCapacity(roster.carrier)
  const collecting = new Set(state.movements.filter(movement => movement.action === MovementAction.COLLECT).map(movement => key(movement.destination)))
  const steps: AiCandidateStep[] = []
  const worth = state.wreckage
    .filter(entry => entry.distance <= SYSTEM_WRECKAGE_MAX_DISTANCE && !collecting.has(key(entry.coordinates)))
    .map(entry => ({
      entry,
      load: entry.plastic + entry.mushroom + entry.plasma * 100,
    }))
    .filter(({ load }) => load >= capacity * 0.25)
    .sort((left, right) => right.load - left.load)
  for (const {
    entry, load 
  } of worth.slice(0, 2)) {
    const city = nearestCity(ctx, entry.coordinates, candidate => countOf(candidate.garrison, roster.carrier) >= 2)
    if (!city) {
      break
    }
    const count = Math.min(countOf(city.garrison, roster.carrier) - 1, Math.ceil(load / capacity))
    steps.push(moveStep({
      kind: 'collect',
      origin_cell: city.cell,
      destination: entry.coordinates,
      troops: [
        {
          code: roster.carrier,
          count,
        },
      ],
      label: `récupération (${entry.coordinates.x}, ${entry.coordinates.y})`,
    }))
  }
  return plan(AiGoalCode.COLLECT_WRECKAGE, ctx, {
    status: steps.length > 0 ? 'active' : 'done',
    reason: worth.length > 0 ? `${worth.length} épave(s) à portée` : 'aucune épave à portée',
    steps,
  })
}

function tradeGoal(ctx: Ctx, needs: Resource): AiGoalPlan {
  const {
    state, roster 
  } = ctx
  const steps: AiCandidateStep[] = []
  for (const order of ordersToRenew(state.market.orders, state.now)) {
    steps.push({
      step: {
        kind: 'cancel_order',
        order_id: order.id,
      },
      queue: { kind: 'instant' },
      label: `ordre annulé (${order.side} ${order.resource}, 12 h)`,
    })
  }
  const renewing = new Set(steps.map(step => step.step.kind === 'cancel_order' ? step.step.order_id : ''))
  const live_orders = state.market.orders.filter(order => !renewing.has(order.id))
  let chain: AiChainStepView[] = []
  for (const city of state.cities) {
    const trading_post = city.levels[BuildingCode.TRADING_POST] ?? 0
    const decision = decideTradeOrder({
      stock: city.stock,
      capacity: city.capacity,
      needs,
      open_orders_in_city: live_orders.filter(order => order.city_id === city.id).length,
      trading_post_level: trading_post,
      orders: live_orders,
      market: state.market,
      default_prices: state.profile.default_prices,
      blocked_since: state.memory.trade_blocked_since as Partial<Record<ExchangeResource, number>>,
      now: state.now,
    })
    if (!decision || !roster.carrier) {
      continue
    }
    const load = decision.side === 'sell'
      ? decision.lots * exchange_lot_size[decision.resource] * (decision.resource === ExchangeResource.PLASMA ? 100 : 1)
      : decision.lots * decision.price * 2
    const carriers_needed = Math.ceil(load / TroopService.getTransportCapacity(roster.carrier))
    // Keep a carrier home for the empire's own transports.
    if (countOf(city.garrison, roster.carrier) < carriers_needed + 1) {
      continue
    }
    steps.push({
      step: {
        kind: 'order',
        city_id: city.id,
        side: decision.side,
        resource: decision.resource,
        lots: decision.lots,
        price: decision.price,
      },
      queue: {
        kind: 'bourse',
        city_id: city.id,
      },
      uses_troops: {
        cell_id: city.cell.id,
        troops: [
          {
            code: roster.carrier,
            count: carriers_needed,
          },
        ],
      },
      label: `Bourse : ${decision.side === 'sell' ? 'vente' : 'achat'} ${decision.lots} lot(s) [r:${decision.resource}] à ${decision.price} · ${city.name}`,
    })
  }
  // Caravans (053) within reach buying a surplus.
  for (const caravan of state.caravans) {
    const city = nearestCity(ctx, caravan.coordinates)
    if (!city || !roster.carrier || distance(city.cell, caravan.coordinates) > SYSTEM_WRECKAGE_MAX_DISTANCE) {
      continue
    }
    const lots = caravanLots({
      stock: city.stock,
      capacity: city.capacity,
      needs,
      resource: caravan.resource,
      lots_left: caravan.lots_left,
    })
    const amount = lots * exchange_lot_size[caravan.resource]
    const count = Math.ceil(amount / TroopService.getTransportCapacity(roster.carrier))
    if (lots < 1 || countOf(city.garrison, roster.carrier) < count + 1) {
      continue
    }
    steps.push(moveStep({
      kind: 'caravan',
      origin_cell: city.cell,
      destination: caravan.coordinates,
      troops: [
        {
          code: roster.carrier,
          count,
        },
      ],
      resources: {
        ...ZERO,
        [caravan.resource]: amount,
      },
      label: `caravane : ${lots} lot(s) [r:${caravan.resource}] à ${caravan.price}`,
    }))
  }
  // No trading post yet: one level once the purifier makes water.
  if (state.cities.every(city => (city.levels[BuildingCode.TRADING_POST] ?? 0) < 1)
    && (ctx.capital.levels[BuildingCode.WATER_PURIFIER] ?? 0) >= 1) {
    const result = chainSteps(ctx, ctx.capital, {
      kind: 'building',
      code: BuildingCode.TRADING_POST,
      level: 1,
    }, 'Bourse')
    chain = result.view
    steps.push(...result.steps)
  }
  return plan(AiGoalCode.TRADE, ctx, {
    status: steps.length > 0 ? 'active' : 'done',
    reason: steps.length > 0 ? 'échanges à faire' : 'rien à échanger',
    chain,
    steps,
  })
}

// ─── Assembly ───────────────────────────────────────────────────────────────────────────────────────────────────────

function buildContext(state: AiState, deficits: AiDeficits): Ctx | null {
  const capital = state.cities.find(city => city.is_capital) ?? state.cities[0]
  if (!capital) {
    return null
  }
  const roster = rosterFor(state.player.faction_code)
  const capital_levels = {
    building: capital.levels,
    technology: state.technologies,
  }
  const targeted = new Set<string>()
  const exploring = new Set<string>()
  const outbound_by_cell = new Map<string, AiTroops>()
  for (const movement of state.movements) {
    if (movement.action === MovementAction.BASE && !movement.is_return) {
      targeted.add(key(movement.destination))
    }
    if (movement.action === MovementAction.EXPLORE) {
      exploring.add(key(movement.destination))
    }
    if (!movement.is_return && (movement.action === MovementAction.TRANSPORT || movement.action === MovementAction.COLLECT || movement.action === MovementAction.CARAVAN)) {
      outbound_by_cell.set(key(movement.origin), addTroops(outbound_by_cell.get(key(movement.origin)) ?? {}, movement.troops))
    }
  }
  // The Agrandissement is not a building level (slice 074), as in the pacing reference.
  const building_levels = state.cities.reduce((sum, city) => sum + pacingBuildingLevels(Object.entries(city.levels)
    .map(([ code, level ]) => ({
      code: code as BuildingCode,
      level: level ?? 0,
    }))), 0)
  return {
    state,
    roster,
    deficits,
    capital,
    // Building levels at the pacing target: the economy only fixes what blocks (§7 « never cheats past them »).
    ahead: building_levels >= state.pacing.building_levels,
    gatherers_unlocked: Boolean(roster.cultivator && isTroopUnlocked(roster.cultivator, capital_levels)),
    carriers_unlocked: Boolean(roster.carrier && isTroopUnlocked(roster.carrier, capital_levels)),
    targeted,
    exploring,
    outbound_by_cell,
  }
}

function buildPlans(ctx: Ctx, needs: Resource): AiGoalPlan[] {
  const army = armyGoal(ctx)
  return withoutRecruitmentInDeficit(ctx.state, [
    defendGoal(ctx),
    coreEconomyGoal(ctx),
    unlockGatherersGoal(ctx),
    staffOutpostsGoal(ctx),
    expandOutpostsGoal(ctx),
    pruneOutpostsGoal(ctx),
    foundCityGoal(ctx),
    growCityGoal(ctx),
    plasmaAndWaterGoal(ctx),
    fortifyGoal(ctx),
    army,
    attackGoal(ctx, AiGoalCode.RAID),
    attackGoal(ctx, AiGoalCode.STRIKE_BACK),
    collectWreckageGoal(ctx),
    tradeGoal(ctx, needs),
    ambushGoal(ctx, army.status === 'done'),
  ])
}

/** Slice 077 §6: no recruitment from `deficit` on, except to answer an attack (`defend`). */
function withoutRecruitmentInDeficit(state: AiState, plans: AiGoalPlan[]): AiGoalPlan[] {
  if (!recruitBlockedByUpkeep(state.upkeep)) {
    return plans
  }
  return plans.map(entry => entry.code === AiGoalCode.DEFEND
    ? entry
    : {
      ...entry,
      steps: entry.steps.filter(step => step.step.kind !== 'recruit'),
    })
}

/** Needs of the active goals (first step per queue) and the resources the top goal's step lacks. */
function goalNeeds(state: AiState, plans: readonly AiGoalPlan[]): { needs: Resource, blocking: Set<keyof Resource> } {
  let needs = ZERO
  const blocking = new Set<keyof Resource>()
  const ordered = [ ...plans ]
    .filter(entry => entry.status !== 'done' && entry.code !== AiGoalCode.DEFEND)
    .sort((left, right) => right.priority - left.priority)
  let top_found = false
  for (const goal of ordered) {
    const seen = new Set<string>()
    for (const step of goal.steps) {
      if (!step.cost) {
        continue
      }
      const queue_key = JSON.stringify(step.queue)
      if (seen.has(queue_key)) {
        continue
      }
      seen.add(queue_key)
      needs = addResource(needs, step.cost)
      const city = state.cities.find(entry => entry.id === step.pay_city_id)
      if (!top_found && city && goal.code !== AiGoalCode.CORE_ECONOMY && !canAfford(city.stock, step.cost)) {
        for (const resource of [
          'plastic',
          'mushroom',
          'plasma',
          'water',
        ] as const) {
          if (city.stock[resource] < step.cost[resource]) {
            blocking.add(resource)
          }
        }
      }
    }
    if (goal.steps.some(step => step.cost) && goal.code !== AiGoalCode.CORE_ECONOMY) {
      top_found = true
    }
  }
  return {
    needs,
    blocking,
  }
}

/**
 * The goals of one AI empire with their chains and candidate steps (slice 058 §1). Two passes: the first, with
 * neutral weights, measures the needs; the deficits they give drive the second (outposts, producers, sites).
 */
export function generateGoalPlans(state: AiState): { plans: AiGoalPlan[], deficits: AiDeficits, blocking: Set<keyof Resource> } {
  const first_ctx = buildContext(state, NEUTRAL_DEFICITS)
  if (!first_ctx) {
    return {
      plans: [],
      deficits: NEUTRAL_DEFICITS,
      blocking: new Set(),
    }
  }
  const first = buildPlans(first_ctx, ZERO)
  const {
    needs, blocking 
  } = goalNeeds(state, first)
  const deficits = computeDeficits({
    state,
    needs,
    blocking,
  })
  const ctx = buildContext(state, deficits) as Ctx
  const plans = buildPlans(ctx, needs).map(entry => markSaving(state, entry))
  return {
    plans,
    deficits,
    blocking,
  }
}

/** `found_city` saves while its next step lacks resources: its cost becomes a reserve (§3). */
function markSaving(state: AiState, goal: AiGoalPlan): AiGoalPlan {
  if (goal.code !== AiGoalCode.FOUND_CITY || goal.status !== 'active') {
    return goal
  }
  const blocked = goal.steps.find(step => {
    const city = state.cities.find(entry => entry.id === step.pay_city_id)
    return step.cost && city && !canAfford(city.stock, step.cost)
  })
  if (!blocked || !blocked.cost || !blocked.pay_city_id) {
    return goal
  }
  return {
    ...goal,
    status: 'saving',
    reason: `${goal.reason} · épargne`,
    reserve: {
      city_id: blocked.pay_city_id,
      resources: blocked.cost,
    },
  }
}
