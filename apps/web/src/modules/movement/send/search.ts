import { ATTACK_MODES, AttackMode, CombatStrategy, MovementAction, STANCES, Stance, TroopCode, WORLD_SIZE } from '@eoneom/api-client'

import { pickSearchValue } from '#helpers/search'

/**
 * Send wizard state (slice 045). The route keeps it in the URL search params, the map drawer of slice 044 in a
 * `useState`: both parse and serialise it here so they validate the same way.
 */
export const MOVEMENT_SEND_STEPS = [ 'destination', 'ordre', 'recap' ] as const
export type MovementSendStep = typeof MOVEMENT_SEND_STEPS[number]

/** Every action a player can order; exchange convoys are created by the server only (slice 035). */
export type SendableAction = Exclude<MovementAction, MovementAction.EXCHANGE>
export const SENDABLE_ACTIONS: readonly SendableAction[] = [
  MovementAction.EXPLORE,
  MovementAction.BASE,
  MovementAction.TRANSPORT,
  MovementAction.ATTACK,
  MovementAction.SPY,
  MovementAction.REINFORCE,
  MovementAction.COLLECT,
  MovementAction.CARAVAN,
  MovementAction.SUPPORT,
  MovementAction.INTERCEPT,
  MovementAction.AMBUSH,
]

export type TroopSelection = Partial<Record<TroopCode, number>>

export interface MovementSendCargo {
  plastic: number
  mushroom: number
  plasma: number
  water: number
}

export const EMPTY_CARGO: MovementSendCargo = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

export interface MovementSendState {
  /** Absent: `ordre` when the destination is set, else `destination` (see `resolveStep`). */
  step?: MovementSendStep
  x?: number
  y?: number
  action?: SendableAction
  troops: TroopSelection
  cargo: MovementSendCargo
  strategy?: CombatStrategy
  /** « Piller » or « Occuper » toward a city or a permanent outpost (slice 070); « Piller » when absent. */
  mode?: AttackMode
  /** Expedition default if the site event times out (slice 049); « Prudence » when absent. */
  stance?: Stance
  /** « Modifier » (slice 068 §5): the movement redirected; its troops and cargo are locked. */
  redirect?: string
  /** Sent from a field post (slice 068 §4.3): its troops and cargo only. */
  post?: string
  /** « Intercepter » (slice 068 §6): the movement hunted; no destination step. */
  target?: string
}

/** URL shape of the state: `troops` is `code:count` pairs joined by `,`. */
export interface MovementSendSearch {
  step?: MovementSendStep
  x?: number
  y?: number
  action?: SendableAction
  troops?: string
  plastic?: number
  mushroom?: number
  plasma?: number
  water?: number
  strategy?: CombatStrategy
  mode?: AttackMode
  stance?: Stance
  redirect?: string
  post?: string
  target?: string
}

/** Ids carried by the URL (`redirect`, `post`, `target`): plain tokens only. */
const toId = (value: unknown): string | undefined =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined

const CARGO_KEYS = [ 'plastic', 'mushroom', 'plasma', 'water' ] as const

const toInteger = (value: unknown): number | undefined => {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isInteger(parsed) ? parsed : undefined
}

const toCoordinate = (value: unknown): number | undefined => {
  const parsed = toInteger(value)
  return parsed !== undefined && parsed >= 1 && parsed <= WORLD_SIZE ? parsed : undefined
}

const toAmount = (value: unknown): number => {
  const parsed = toInteger(value)
  return parsed !== undefined && parsed > 0 ? parsed : 0
}

/** `legionnaire:20,interceptor:5` → selection; unknown codes and counts ≤ 0 are dropped. */
export const parseTroops = (value: unknown): TroopSelection => {
  if (typeof value !== 'string') return {}
  const codes = Object.values(TroopCode) as string[]
  return value.split(',').reduce<TroopSelection>((selection, pair) => {
    const [ code, raw_count ] = pair.split(':')
    const count = toInteger(raw_count)
    if (!codes.includes(code) || count === undefined || count <= 0) return selection
    return { ...selection, [code]: count }
  }, {})
}

const serializeTroops = (selection: TroopSelection): string | undefined => {
  const pairs = selectedTroopList(selection).map(({ code, count }) => `${code}:${count}`)
  return pairs.length ? pairs.join(',') : undefined
}

/** Selected stacks with a positive count, in selection order. */
export const selectedTroopList = (selection: TroopSelection): { code: TroopCode; count: number }[] =>
  (Object.entries(selection) as [TroopCode, number | undefined][])
    .filter((entry): entry is [TroopCode, number] => (entry[1] ?? 0) > 0)
    .map(([ code, count ]) => ({ code, count }))

export const parseMovementSendSearch = (raw: Record<string, unknown>): MovementSendState => {
  const x = toCoordinate(raw.x)
  const y = toCoordinate(raw.y)
  const both = x !== undefined && y !== undefined
  return {
    step: pickSearchValue(MOVEMENT_SEND_STEPS, raw.step),
    x: both ? x : undefined,
    y: both ? y : undefined,
    action: pickSearchValue(SENDABLE_ACTIONS, raw.action),
    troops: parseTroops(raw.troops),
    cargo: {
      plastic: toAmount(raw.plastic),
      mushroom: toAmount(raw.mushroom),
      plasma: toAmount(raw.plasma),
      water: toAmount(raw.water),
    },
    strategy: pickSearchValue(Object.values(CombatStrategy), raw.strategy),
    mode: pickSearchValue(ATTACK_MODES, raw.mode),
    stance: pickSearchValue(STANCES, raw.stance),
    redirect: toId(raw.redirect),
    post: toId(raw.post),
    target: toId(raw.target),
  }
}

/** Drops empty values so the URL only carries what the player chose. */
export const serializeMovementSendState = (state: MovementSendState): MovementSendSearch => {
  const search: MovementSendSearch = {}
  if (state.step) search.step = state.step
  if (state.x !== undefined && state.y !== undefined) {
    search.x = state.x
    search.y = state.y
  }
  if (state.action) search.action = state.action
  const troops = serializeTroops(state.troops)
  if (troops) search.troops = troops
  for (const key of CARGO_KEYS) {
    if (state.cargo[key] > 0) search[key] = state.cargo[key]
  }
  if (state.strategy) search.strategy = state.strategy
  if (state.mode) search.mode = state.mode
  if (state.stance) search.stance = state.stance
  if (state.redirect) search.redirect = state.redirect
  if (state.post) search.post = state.post
  if (state.target) search.target = state.target
  return search
}

/** Route `validateSearch`: invalid values are dropped. */
export const validateMovementSendSearch = (raw: Record<string, unknown>): MovementSendSearch =>
  serializeMovementSendState(parseMovementSendSearch(raw))

/** An interception order: the action and its target, no destination. */
export const isInterception = (state: MovementSendState): state is MovementSendState & { target: string } =>
  state.action === MovementAction.INTERCEPT && Boolean(state.target)

export const hasDestination = (state: MovementSendState): state is MovementSendState & { x: number; y: number } =>
  state.x !== undefined && state.y !== undefined

/**
 * Step shown for a state: the default when absent, then the guards (`ordre` needs a destination, `recap` an action
 * and troops). Rules that need server data (destination kind, availability) are applied by the wizard.
 */
export const resolveStep = (state: MovementSendState): MovementSendStep => {
  // A redirection moves the movement's own troops (slice 068 §5): none are chosen in the URL.
  const hasTroops = Boolean(state.redirect) || selectedTroopList(state.troops).length > 0
  // « Intercepter » (slice 068 §6.2): the server picks the meeting cell, there is no destination step.
  if (isInterception(state)) {
    return state.step === 'recap' && hasTroops ? 'recap' : 'ordre'
  }
  const requested = state.step ?? (hasDestination(state) ? 'ordre' : 'destination')
  if (requested === 'destination' || !hasDestination(state)) return 'destination'
  if (requested === 'recap' && (!state.action || !hasTroops)) return 'ordre'
  return requested
}
