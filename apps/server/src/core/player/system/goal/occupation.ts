import { CombatStrategy } from '#core/combat/value/combat-strategy'
import {
  garrisonPower,
  requiredPower,
  tributeTotal,
  unitPower,
} from '#core/occupation/service'
import type { OccupationView } from '#core/occupation/view'
import type { AiRoster } from '#core/player/system/goal/roster'
import type {
  AiCity,
  AiMovement,
  AiMoveTroops,
  AiStep,
} from '#core/player/system/goal/type'
import { TroopService } from '#core/troop/service'
import type { TroopCode } from '#core/troop/constant/code'
import { WorldService } from '#core/world/service'
import type { Coordinates } from '#core/world/value/coordinates'

/** Slice 070 §8: an attack « Occuper » needs this much of the target's required power, with carriers. */
const AI_OCCUPY_POWER_RATIO = 1.5
/** The occupier reinforces below this coverage. */
const AI_REINFORCE_COVERAGE = 1.2
/** « Légère » above this resistance. */
const AI_LIGHT_POLICY_RESISTANCE = 60
/** The occupation is lifted above this resistance while the garrison is below the requirement. */
const AI_WITHDRAW_RESISTANCE = 85
/** The tribute is hauled once it holds this many hours of production (« every 6 h »). */
const AI_HAUL_HOURS = 6
/** The owner revolts, or sends a liberation, when the insurgent side reaches this share of the garrison's power. */
const AI_REVOLT_POWER_RATIO = 1.2
/** Hidden units recruited per tick in an occupied city while the stock allows. */
const AI_HIDDEN_RECRUIT_BATCH = 5

type AiOccupationStep = { step: AiStep, label: string }

const sameCell = (left: Coordinates, right: Coordinates): boolean => left.x === right.x && left.y === right.y

const distance = (left: Coordinates, right: Coordinates): number => WorldService.getDistance({
  origin: left,
  destination: right,
})

const coordinatesOf = (city: AiCity): Coordinates => ({
  x: city.cell.x,
  y: city.cell.y,
})

/** Idle combat units of a city, keeping 30 % home (as a raid). */
function strikeForce(city: AiCity): AiMoveTroops {
  return Object.entries(city.garrison)
    .filter(([
      code,
      count,
    ]) => (count ?? 0) > 0 && TroopService.hasCombatUnit([ code as TroopCode ]))
    .map(([
      code,
      count,
    ]) => ({
      code: code as TroopCode,
      count: Math.floor((count ?? 0) * 0.7),
    }))
    .filter(troop => troop.count > 0)
}

/** The fewest units of `troops` (strongest first) whose power reaches `power`; all of them when it is not enough. */
function unitsForPower(troops: AiMoveTroops, power: number): AiMoveTroops {
  const picked: AiMoveTroops = []
  let left = power
  for (const troop of [ ...troops ].sort((a, b) => unitPower(b.code) - unitPower(a.code))) {
    if (left <= 0) {
      break
    }
    const each = unitPower(troop.code)
    const count = each > 0 ? Math.min(troop.count, Math.ceil(left / each)) : 0
    if (count > 0) {
      picked.push({
        code: troop.code,
        count,
      })
      left -= count * each
    }
  }
  return picked
}

/**
 * « Occuper » or « Piller » for an AI attack on a settlement (slice 070 §8): only a profile that may occupy, toward a
 * city, with carriers, and an army at least 1.5 × the city's required power (its full militia × one unit's power).
 */
export function aiAttackMode({
  may_occupy,
  target_kind,
  full_militia,
  army,
  carriers,
}: {
  may_occupy: boolean
  target_kind: 'city' | 'outpost'
  full_militia: number
  army: AiMoveTroops
  carriers: number
}): 'raid' | 'occupy' {
  if (!may_occupy || target_kind !== 'city' || carriers <= 0) {
    return 'raid'
  }
  return garrisonPower(army) >= AI_OCCUPY_POWER_RATIO * requiredPower(full_militia) ? 'occupy' : 'raid'
}

/**
 * What an AI empire does about its occupations (slice 070 §8), a pure decision over the occupation views (as the AI
 * sees them), its cities and its movements:
 * - as occupier: lift the occupation above resistance 85 with coverage < 1; « Légère » above resistance 60
 *   (« Normale » otherwise); haul the tribute once it holds 6 h of production; reinforce below coverage 1.2 from the
 *   nearest city;
 * - as owner: revolt at 1.2 × the garrison's power outside the cooldown; otherwise send a liberation from another city
 *   when it would bring the insurgents there, and recruit hidden units in an occupied city.
 * One movement per occupation at a time: nothing is sent toward a place an own movement is already heading to.
 */
export function decideOccupationSteps({
  occupations,
  cities,
  movements,
  roster,
  now,
}: {
  occupations: OccupationView[]
  cities: AiCity[]
  movements: AiMovement[]
  roster: AiRoster
  now: number
}): AiOccupationStep[] {
  const steps: AiOccupationStep[] = []
  const heading = (destination: Coordinates): boolean => movements.some(movement => !movement.is_return && sameCell(movement.destination, destination))
  const name = (view: OccupationView): string => `${view.location.name ?? (view.location.kind === 'city' ? 'ville' : 'avant-poste')} (${view.coordinates.x}, ${view.coordinates.y})`

  for (const view of occupations) {
    if (view.role === 'occupier') {
      if (view.resistance > AI_WITHDRAW_RESISTANCE && view.coverage < 1) {
        steps.push({
          step: {
            kind: 'occupation_withdraw',
            occupation_id: view.id,
          },
          label: `levée de l'occupation de ${name(view)}`,
        })
        continue
      }
      const policy = view.resistance > AI_LIGHT_POLICY_RESISTANCE ? 'light' : 'normal'
      if (policy !== view.policy) {
        steps.push({
          step: {
            kind: 'occupation_policy',
            occupation_id: view.id,
            policy,
          },
          label: `tribut ${policy === 'light' ? 'léger' : 'normal'} sur ${name(view)}`,
        })
      }
      const cap = tributeTotal(view.tribute_cap)
      const carriers = view.garrison.filter(row => row.code === roster.carrier && row.count > 0)
      const home = [ ...cities ].sort((a, b) => distance(coordinatesOf(a), view.coordinates) - distance(coordinatesOf(b), view.coordinates))[0]
      if (home && carriers.length > 0 && tributeTotal(view.tribute) > 0 && tributeTotal(view.tribute) >= cap * AI_HAUL_HOURS / 24) {
        steps.push({
          step: {
            kind: 'occupation_haul',
            occupation_id: view.id,
            troops: carriers.map(row => ({
              code: row.code,
              count: row.count,
            })),
            destination: coordinatesOf(home),
          },
          label: `rapatriement du tribut de ${name(view)}`,
        })
      }
      if (view.coverage < AI_REINFORCE_COVERAGE && !heading(view.coordinates)) {
        const missing = AI_REINFORCE_COVERAGE * view.required_power - view.garrison_power
        const source = [ ...cities ]
          .filter(city => strikeForce(city).length > 0)
          .sort((a, b) => distance(coordinatesOf(a), view.coordinates) - distance(coordinatesOf(b), view.coordinates))[0]
        const troops = source ? unitsForPower(strikeForce(source), missing) : []
        if (source && troops.length > 0) {
          steps.push({
            step: {
              kind: 'base',
              purpose: 'reinforce',
              origin: coordinatesOf(source),
              destination: view.coordinates,
              troops,
            },
            label: `renfort de la garnison de ${name(view)}`,
          })
        }
      }
      continue
    }

    if (view.role !== 'owner') {
      continue
    }
    const insurgents = view.insurgent_power ?? 0
    const needed = AI_REVOLT_POWER_RATIO * view.garrison_power
    const cooled = view.revolt_cooldown_until === null || view.revolt_cooldown_until <= now
    if (cooled && insurgents >= needed) {
      steps.push({
        step: {
          kind: 'revolt',
          occupation_id: view.id,
          strategy: CombatStrategy.BALANCED,
        },
        label: `révolte à ${name(view)}`,
      })
      continue
    }
    if (!heading(view.coordinates)) {
      const source = cities
        .filter(city => !sameCell(coordinatesOf(city), view.coordinates))
        .map(city => ({
          city,
          army: strikeForce(city),
        }))
        .filter(candidate => candidate.army.length > 0)
        .sort((a, b) => garrisonPower(b.army) - garrisonPower(a.army))[0]
      if (source && garrisonPower(source.army) + insurgents >= needed) {
        steps.push({
          step: {
            kind: 'attack',
            origin: coordinatesOf(source.city),
            destination: view.coordinates,
            troops: source.army,
            strategy: CombatStrategy.BALANCED,
            target_player_id: view.occupier.id,
          },
          label: `libération de ${name(view)}`,
        })
      }
    }
    const basic = roster.combat[0]
    if (view.location.kind === 'city' && basic) {
      steps.push({
        step: {
          kind: 'recruit',
          city_id: view.location.id,
          troop: basic,
          count: AI_HIDDEN_RECRUIT_BATCH,
        },
        label: `unités cachées à ${name(view)}`,
      })
    }
  }
  return steps
}
