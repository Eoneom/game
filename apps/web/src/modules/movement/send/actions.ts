import { MovementAction, TroopCode, TroopRole, troop_role } from '@eoneom/api-client'

import { MovementActionLabels } from '#movement/translations'
import { isScoutOnlySelection } from '#movement/spy'
import { isCombatOnlySelection } from '#movement/reinforce'
import { SendableAction, TroopSelection, selectedTroopList } from '#movement/send/search'
import { type TerritoryOwnerLike, territoryBanReason } from '#territory/format'

/**
 * Destination × action matrix and troop rules of the send wizard (slice 045). They mirror the server checks of
 * `createTroopMovement` so the wizard hides or disables what the server would refuse; the server stays the authority.
 */
export type DestinationKind =
  | 'unknown'
  | 'own_city'
  | 'own_outpost'
  | 'allied_city'
  | 'friendly'
  | 'enemy_city'
  | 'enemy_outpost'
  | 'empty'

const DESTINATION_ACTIONS: Record<DestinationKind, readonly SendableAction[]> = {
  unknown: [ MovementAction.EXPLORE ],
  // Temporary outpost; « Fouiller la case » re-explores to reveal wreckage (slice 048); attack and spy reach a field
  // stack (stacks are not on the map).
  empty: [ MovementAction.BASE, MovementAction.EXPLORE, MovementAction.ATTACK, MovementAction.SPY, MovementAction.AMBUSH ],
  own_city: [ MovementAction.BASE, MovementAction.TRANSPORT ],
  own_outpost: [ MovementAction.BASE, MovementAction.TRANSPORT ],
  // « Soutenir » and guild board deliveries or pickups (slice 056) reach any city of the faction; a « Renfort à gages »
  // job opens reinforcement outside the alliance.
  allied_city: [ MovementAction.REINFORCE, MovementAction.SUPPORT, MovementAction.TRANSPORT ],
  friendly: [ MovementAction.SUPPORT, MovementAction.TRANSPORT, MovementAction.REINFORCE ],
  enemy_city: [ MovementAction.ATTACK, MovementAction.SPY ],
  enemy_outpost: [ MovementAction.ATTACK, MovementAction.SPY ],
}

/** Orders that fight and take a strategy: attacks, interceptions and ambushes (slice 068). */
export const isCombatOrder = (action: SendableAction | undefined): boolean =>
  action === MovementAction.ATTACK || action === MovementAction.INTERCEPT || action === MovementAction.AMBUSH

export const actionsForDestination = (kind: DestinationKind): readonly SendableAction[] => DESTINATION_ACTIONS[kind]

/** « Baser » takes the labels of the 044 cell menu; list rows keep `MovementActionLabels`. */
export const actionLabel = (action: SendableAction, kind?: DestinationKind): string => {
  if (action === MovementAction.EXPLORE && kind === 'empty') return 'Fouiller la case'
  if (action === MovementAction.BASE && kind === 'empty') return 'Établir un avant-poste'
  if (action === MovementAction.BASE && (kind === 'own_city' || kind === 'own_outpost')) return 'Stationner'
  return MovementActionLabels[action]
}

export const NO_ACTION_ON_FRIENDLY = 'Aucune action possible : cette case appartient à votre faction.'
const GUILD_TRANSPORT_HINT = 'Livraison ou chargement d\'une commande de guilde'
const HIRED_REINFORCE_HINT = 'Avec une commande « Renfort à gages » prise'
const SUPPORT_HINT = 'Ingénieurs et équipes de soutien, sans unité de combat'
const SUPPORT_NO_COMBAT = 'Un soutien n\'emmène aucune unité de combat.'
export const ESPIONAGE_REQUIRED = 'Recherchez l\'Espionnage pour envoyer des espions.'
const FIELD_STACK_ONLY = 'Seulement si des troupes ennemies s\'y trouvent'
/** Slice 068 §7.1: what an ambush does, in the order step. */
export const AMBUSH_HINT = 'Attaque toute troupe ennemie qui traverse la case'
/** Slice 068 §15: the ambush summary. */
export const AMBUSH_SUMMARY = 'Vos troupes attaqueront toute troupe ennemie qui traversera cette case (24 h, prolongeable). Cachées sous Détection 3.'
export const SEARCH_CELL_HINT = 'Révèle les épaves éventuelles'
export const BLIND_COLLECT_HINT = 'Aucune épave connue ici : vous irez à l\'aveugle.'
export const COLLECTORS_ONLY = 'Seuls les transporteurs et les récupérateurs ramassent les épaves.'

/** The site an `explore` would target (slice 049). */
interface SiteOptions {
  site?: { kind: 'public' | 'trace' | 'dig' | 'surfacing'; visited_by_me: boolean } | null
}

const EXPLORE_SITE_LABEL = 'Explorer le site'
const SITE_ALREADY_VISITED = 'Vous avez déjà fouillé ce site.'
const SITE_BASE_REFUSED = 'Impossible sur un site d\'intérêt'
const SITE_EXPLORE_HINT = 'Vos troupes attendront vos ordres sur place.'

/** Who claims the destination, as the viewer may see it (slice 065): no camp on another player's land. */
interface TerritoryOptions {
  territory?: TerritoryOwnerLike | null
}

/** An active merchant caravan on the destination (slice 053). */
interface CaravanOptions {
  caravan?: { remaining_lots: number, player_remaining_lots: number } | null
}

const CARAVAN_SOLD_OUT = 'La caravane n\'achète plus rien (demande épuisée ou votre part atteinte).'
const CARAVAN_HINT = 'Premier arrivé, premier servi'
const CARRIERS_ONLY = 'Seuls les transporteurs peuvent vendre à la caravane.'

/** What the viewer knows of a cell's wreckage, for « Récupérer » (slice 048). */
interface WreckageOptions {
  /** A record of the viewer, or visible event wreckage, on the destination. */
  wreckage_known?: boolean
  /** The action asked by a deep link: `collect` is offered even without knowledge (blind pickup). */
  requested?: SendableAction
  /** The destination is the origin's own cell: only a local pickup is allowed there. */
  local?: boolean
}

export interface ActionChoice {
  action: SendableAction
  label: string
  /** Shown but not selectable. */
  disabled_reason?: string
  hint?: string
}

/** « Récupérer » is offered on every known destination with known wreckage, or when a deep link asks for it. */
const offersCollect = ({
  kind,
  wreckage_known = false,
  requested,
}: { kind: DestinationKind } & WreckageOptions): boolean =>
  kind !== 'unknown' && (wreckage_known || requested === MovementAction.COLLECT)

const choiceHint = (action: SendableAction, kind: DestinationKind, wreckage_known: boolean): string | undefined => {
  if (kind === 'empty' && (action === MovementAction.ATTACK || action === MovementAction.SPY)) return FIELD_STACK_ONLY
  if (kind === 'empty' && action === MovementAction.EXPLORE) return SEARCH_CELL_HINT
  if (action === MovementAction.AMBUSH) return AMBUSH_HINT
  if (action === MovementAction.COLLECT && !wreckage_known) return BLIND_COLLECT_HINT
  if (action === MovementAction.TRANSPORT && (kind === 'friendly' || kind === 'allied_city')) return GUILD_TRANSPORT_HINT
  if (action === MovementAction.REINFORCE && kind === 'friendly') return HIRED_REINFORCE_HINT
  if (action === MovementAction.SUPPORT) return SUPPORT_HINT
  return undefined
}

export const actionChoices = ({
  kind,
  espionage_level,
  wreckage_known = false,
  requested,
  local = false,
  site = null,
  caravan = null,
  territory = null,
}: {
  kind: DestinationKind
  espionage_level: number
} & WreckageOptions & SiteOptions & CaravanOptions & TerritoryOptions): ActionChoice[] => {
  const actions: SendableAction[] = local ? [] : [ ...actionsForDestination(kind) ]
  // « Vendre à la caravane » (slice 053): first, on the active caravan's cell.
  if (caravan && !local) actions.unshift(MovementAction.CARAVAN)
  // « Explorer le site » (slice 049): offered on any cell with a visible site, first.
  if (site && !local) {
    const index = actions.indexOf(MovementAction.EXPLORE)
    if (index >= 0) actions.splice(index, 1)
    actions.unshift(MovementAction.EXPLORE)
  }
  if (offersCollect({ kind, wreckage_known, requested })) actions.push(MovementAction.COLLECT)
  return actions.map(action => {
    if (action === MovementAction.CARAVAN) {
      const sold_out = Boolean(caravan && (caravan.remaining_lots <= 0 || caravan.player_remaining_lots <= 0))
      return {
        action,
        label: MovementActionLabels[action],
        disabled_reason: sold_out ? CARAVAN_SOLD_OUT : undefined,
        hint: sold_out ? undefined : CARAVAN_HINT,
      }
    }
    if (site && action === MovementAction.EXPLORE) {
      const visited = site.kind === 'public' && site.visited_by_me
      return {
        action,
        label: EXPLORE_SITE_LABEL,
        disabled_reason: visited ? SITE_ALREADY_VISITED : undefined,
        hint: visited ? undefined : SITE_EXPLORE_HINT,
      }
    }
    return {
      action,
      label: actionLabel(action, kind),
      disabled_reason: action === MovementAction.SPY && espionage_level < 1
        ? ESPIONAGE_REQUIRED
        : action === MovementAction.BASE && kind === 'empty' && territoryBanReason(territory)
          ? territoryBanReason(territory)
          : action === MovementAction.BASE && site?.kind === 'public' ? SITE_BASE_REFUSED : undefined,
      hint: choiceHint(action, kind, wreckage_known),
    }
  })
}

/** The action the wizard uses: the requested one when the destination allows it, else the only choice, if any. */
export const resolveAction = ({
  requested,
  kind,
  espionage_level,
  wreckage_known,
  local,
  site,
  caravan,
  territory,
}: {
  requested: SendableAction | undefined
  kind: DestinationKind | undefined
  espionage_level: number
} & Omit<WreckageOptions, 'requested'> & SiteOptions & CaravanOptions & TerritoryOptions): SendableAction | undefined => {
  if (!kind) return undefined
  const enabled = actionChoices({ kind, espionage_level, wreckage_known, requested, local, site, caravan, territory }).filter(choice => !choice.disabled_reason)
  if (requested && enabled.some(choice => choice.action === requested)) return requested
  return enabled.length === 1 ? enabled[0].action : undefined
}

/** Why a troop cannot join this order (`null` when it can). */
export const troopRestriction = (action: SendableAction | undefined, code: TroopCode): string | null => {
  const role = troop_role[code]
  if ((action === MovementAction.ATTACK || action === MovementAction.INTERCEPT || action === MovementAction.AMBUSH) && role === TroopRole.SCOUT) {
    return 'Les éclaireurs ne peuvent pas attaquer.'
  }
  if (action === MovementAction.SPY && role !== TroopRole.SCOUT) {
    return 'Seuls les éclaireurs peuvent espionner.'
  }
  if (action === MovementAction.REINFORCE && role !== TroopRole.COMBAT) {
    return 'Seules les unités de combat peuvent renforcer.'
  }
  if (action === MovementAction.COLLECT && role !== TroopRole.CARRIER && role !== TroopRole.SALVAGER) {
    return COLLECTORS_ONLY
  }
  if (action === MovementAction.CARAVAN && role !== TroopRole.CARRIER) {
    return CARRIERS_ONLY
  }
  if (action === MovementAction.SUPPORT && role === TroopRole.COMBAT) {
    return SUPPORT_NO_COMBAT
  }
  // Slice 056: the « Caravane blindée » only transports and moves home.
  if (code === TroopCode.MERCHANTS_CARAVAN && action !== undefined && action !== MovementAction.TRANSPORT && action !== MovementAction.BASE) {
    return 'La caravane blindée ne sert qu\'aux transports et aux livraisons.'
  }
  return null
}

/** Keeps the counts of the troops the action allows and zeroes the others. */
export const restrictSelection = (
  selection: TroopSelection,
  action: SendableAction | undefined
): { selection: TroopSelection; removed: boolean } => {
  let removed = false
  const next: TroopSelection = {}
  for (const { code, count } of selectedTroopList(selection)) {
    if (troopRestriction(action, code)) {
      removed = true
    } else {
      next[code] = count
    }
  }
  return { selection: next, removed }
}

/** What still prevents « Suivant » for this order, in the server's check order; empty when it can go. */
export const orderBlockers = ({
  action,
  selection,
  cargo_load,
  transport_capacity,
  empty_transport_allowed = false,
}: {
  action: SendableAction | undefined
  selection: TroopSelection
  /** A city of another player of the faction: empty carriers may pick up a guild job's goods (slice 056). */
  empty_transport_allowed?: boolean
  /** Weighted cargo (`resource_transport_weight`). */
  cargo_load: number
  transport_capacity: number
}): string[] => {
  if (!action) return [ 'Choisissez un ordre.' ]
  const troops = selectedTroopList(selection)
  if (troops.length === 0) return [ 'Sélectionnez au moins une unité.' ]
  if ((action === MovementAction.ATTACK || action === MovementAction.INTERCEPT || action === MovementAction.AMBUSH)
    && !troops.some(troop => troop_role[troop.code] === TroopRole.COMBAT)) {
    return [ 'Une attaque doit compter au moins une unité de combat.' ]
  }
  if (action === MovementAction.SPY && !isScoutOnlySelection(troops)) {
    return [ 'Seuls les éclaireurs peuvent espionner.' ]
  }
  if (action === MovementAction.REINFORCE && !isCombatOnlySelection(troops)) {
    return [ 'Seules les unités de combat peuvent renforcer.' ]
  }
  if (action === MovementAction.COLLECT && troops.some(troop => troopRestriction(action, troop.code))) {
    return [ COLLECTORS_ONLY ]
  }
  if (action === MovementAction.CARAVAN) {
    if (troops.some(troop => troopRestriction(action, troop.code))) return [ CARRIERS_ONLY ]
    if (cargo_load <= 0) return [ 'Choisissez des lots à vendre.' ]
    if (cargo_load > transport_capacity) return [ 'La cargaison dépasse la capacité de transport.' ]
  }
  if (action === MovementAction.SUPPORT && troops.some(troop => troopRestriction(action, troop.code))) {
    return [ SUPPORT_NO_COMBAT ]
  }
  if (action === MovementAction.TRANSPORT) {
    if (cargo_load <= 0 && !empty_transport_allowed) return [ 'Choisissez des ressources à transporter.' ]
    if (cargo_load > transport_capacity) return [ 'La cargaison dépasse la capacité de transport.' ]
  }
  return []
}
