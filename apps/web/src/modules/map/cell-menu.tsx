import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CellState, Coordinates, MovementAction, Terrain, WorldMarkerRelation, isLivableTerrain, isOutpostAllowedTerrain, isPassableTerrain } from '@eoneom/api-client'
import classNames from 'classnames'

import { formatCoordinates } from '#helpers/coordinates'
import { SendableAction } from '#movement/send/search'
import { TERRAIN_LABELS } from '#map/relief'
import { useDialogFocus } from '#ui/dialog-focus'
import { staleHint } from '#map/fog'
import { type TerritoryOwnerLike, territoryBanReason } from '#territory/format'

/** What the client knows about a cell when the player clicks it (slices 044 / 064). */
export interface MapCellContext {
  /** Inconnu, Cartographié or En vue for the viewer's side (slice 064). */
  state: CellState
  city: { id: string; relation: WorldMarkerRelation } | null
  outpost: { id: string; relation: WorldMarkerRelation } | null
  /** The cell of the location the map acts from (route city or outpost). */
  isOrigin: boolean
  espionageLevel: number
  /** The viewer has a wreckage record for the cell, or it holds visible event wreckage (slice 048). */
  knownWreckage?: boolean
  movementCapacity?: { used: number; limit: number }
  outpostCapacity?: { count: number; limit: number }
  /** A site visible to the viewer on the cell (slice 049). */
  site?: { kind: 'public' | 'trace' | 'dig' | 'surfacing'; visited_by_me: boolean } | null
  /** Cell-target relic powers ready now: awake held copies, off cooldown (slice 050). */
  relicPowers?: MapRelicPower[]
  /** An active merchant caravan stands on the cell (slice 053). */
  caravan?: boolean
  /** Terrain of the cell (slice 055): impassable cells take no movement, settling rules grey out actions. */
  terrain?: Terrain
  /** The clicked cell (« Avancer vers… » compares it with the reconnaissance's own cell). */
  coordinates?: Coordinates
  /** The settlement shown is a sighting: when it was last seen (slice 064). */
  seenAt?: number | null
  /** « Avancer vers… » mode (slice 064): the reconnaissance the map acts from. */
  fromReconnaissance?: { post_id: string; coordinates: Coordinates } | null
  /** Who claims the cell, as the viewer may see it (slice 065): no camp on another player's land. */
  territory?: TerritoryOwnerLike | null
  /** Slice 076: a storm or mist over the cell (now or within 1 h) that the viewer, with Météorologie, may seed. */
  seedableEventId?: string | null
}

/** A relic power the viewer may use on a cell (« Relevé », « Regard »). */
export interface MapRelicPower {
  copy_id: string
  power_id: string
  /** Power name, « ??? » while unrevealed. */
  name: string
  relic_name: string
  /** « 500 eau » */
  cost: string
}

export interface MapCellAction {
  key: string
  label: string
  /** Opens the send wizard with this action. */
  action?: SendableAction
  /** « Fonder une ville »: the outpost page holds the settle form. */
  settleOutpostId?: string
  disabledReason?: string
  /** Short explanation under the label. */
  hint?: string
  /** « Utiliser une relique ici » (slice 050): asks for a confirmation, then activates the power on the cell. */
  relic?: MapRelicPower
  /** « Avancer vers… » (slice 064): the scouts of this reconnaissance explore the cell. */
  advance?: { post_id: string }
  /** « Ensemencer » (slice 076): opens the seeding dialog over this settlement. */
  seed?: { world_event_id: string, target: { kind: 'city' | 'outpost', id: string } }
}

export const SAME_FACTION_NOTICE = 'Aucune action possible sur un emplacement de votre faction'
const CURRENT_LOCATION_NOTICE = 'Emplacement actuel : choisissez une autre case comme destination.'
export const ESPIONAGE_DISABLED = 'Recherchez Espionnage'
export const OUTPOST_LIMIT_REACHED = 'Limite d\'avant-postes atteinte'
export const SEARCH_CELL_HINT = 'Révèle les épaves éventuelles'
const EXPLORE_SITE_LABEL = 'Explorer le site'
const SITE_VISITED_REASON = 'Déjà fouillé'
const SITE_BASE_REASON = 'Impossible sur un site d\'intérêt'
const RELIC_USE_LABEL = 'Utiliser une relique ici'
const ADVANCE_LABEL = 'Avancer vers…'
const AMBUSH_CELL_HINT = 'Attaque toute troupe ennemie qui traverse la case'
const SEED_LABEL = 'Ensemencer'

/** « Infranchissable (Mer) » (slice 055 §4). */
export const impassableReason = (terrain: Terrain): string => `Infranchissable (${TERRAIN_LABELS[terrain]})`
/** « Pas d'avant-poste ici (Sommet) » (slice 055 §5). */
const outpostTerrainReason = (terrain: Terrain): string => `Pas d'avant-poste ici (${TERRAIN_LABELS[terrain]})`
/** « Pas de ville ici (Montagne) » (slice 055 §5). */
export const cityTerrainReason = (terrain: Terrain): string => `Pas de ville ici (${TERRAIN_LABELS[terrain]})`

export const movementLimitReason = ({ used, limit }: { used: number; limit: number }): string =>
  `Mouvements ${used} / ${limit} — limite atteinte`

const send = (action: SendableAction, label: string, disabledReason?: string, hint?: string): MapCellAction => ({
  key: action,
  label,
  action,
  disabledReason,
  hint,
})

/**
 * Actions the server would accept for this destination, from what the client knows (slice 044). Troop composition
 * is chosen in the wizard, where the remaining rules apply; the server stays the authority.
 */
export const mapCellActions = (context: MapCellContext): { actions: MapCellAction[]; notice?: string; stale?: string } => {
  const capacity = context.movementCapacity
  const capReason = capacity && capacity.used >= capacity.limit ? movementLimitReason(capacity) : undefined
  const withCap = (action: MapCellAction): MapCellAction =>
    action.action && capReason && !action.disabledReason ? { ...action, disabledReason: capReason } : action

  const settlement = context.city
    ? { kind: 'city' as const, ...context.city }
    : context.outpost ? { kind: 'outpost' as const, ...context.outpost } : null

  let actions: MapCellAction[] = []
  let notice: string | undefined

  // Inconnu (slice 064): nothing is shown there, only « Explorer » (or « Explorer le site » below) reaches it.
  if (context.state === 'unknown') {
    actions = [ send(MovementAction.EXPLORE, 'Explorer') ]
  } else if (!settlement) {
    const outposts = context.outpostCapacity
    actions = [
      send(
        MovementAction.BASE,
        'Établir un avant-poste',
        // Slice 065: another player's land comes before the cap and terrain reasons.
        territoryBanReason(context.territory) ?? (outposts && outposts.count >= outposts.limit ? OUTPOST_LIMIT_REACHED : undefined)
      ),
      // Re-exploring a field cell searches it for wreckage (slice 048).
      send(MovementAction.EXPLORE, 'Fouiller la case', undefined, SEARCH_CELL_HINT),
      // « Embuscade » (slice 068 §7.1): troops hidden on the cell attack every enemy movement crossing it.
      send(MovementAction.AMBUSH, 'Embuscade', undefined, AMBUSH_CELL_HINT),
    ]
  } else if (settlement.relation === 'mine') {
    actions = [
      send(MovementAction.TRANSPORT, 'Transporter'),
      send(MovementAction.BASE, 'Stationner'),
    ]
    if (settlement.kind === 'outpost') {
      // A camp claims nothing: its cell may lie in another player's territory since (slice 065).
      actions.push({ key: 'settle', label: 'Fonder une ville', settleOutpostId: settlement.id, disabledReason: territoryBanReason(context.territory) })
    }
  } else if (settlement.relation === 'ally') {
    if (settlement.kind === 'city') {
      actions = [ send(MovementAction.REINFORCE, 'Renforcer') ]
    } else {
      notice = SAME_FACTION_NOTICE
    }
  } else if (settlement.relation === 'faction') {
    notice = SAME_FACTION_NOTICE
  } else {
    actions = [
      send(MovementAction.ATTACK, 'Attaquer'),
      send(MovementAction.SPY, 'Espionner', context.espionageLevel < 1 ? ESPIONAGE_DISABLED : undefined),
    ]
  }

  // « Ensemencer » (slice 076) on an own or allied settlement under a storm or mist, now or within the hour.
  if (settlement && context.seedableEventId && context.state !== 'unknown' && (settlement.relation === 'mine' || settlement.relation === 'ally')) {
    actions.push({
      key: 'seed',
      label: SEED_LABEL,
      seed: { world_event_id: context.seedableEventId, target: { kind: settlement.kind, id: settlement.id } },
    })
  }

  // « Explorer le site » (slice 049) replaces the plain explore on a cell holding a visible site.
  if (context.site && (!settlement || context.state === 'unknown')) {
    actions = actions
      .filter(action => action.action !== MovementAction.EXPLORE)
      .map(action => action.action === MovementAction.BASE && context.site?.kind === 'public' && !action.disabledReason
        ? { ...action, disabledReason: SITE_BASE_REASON }
        : action)
    actions.unshift({
      key: 'explore_site',
      label: EXPLORE_SITE_LABEL,
      action: MovementAction.EXPLORE,
      disabledReason: context.site.kind === 'public' && context.site.visited_by_me ? SITE_VISITED_REASON : undefined,
    })
  }

  if (context.isOrigin) {
    actions = actions.filter(action => !action.action)
    notice = CURRENT_LOCATION_NOTICE
  }

  // Terrain (slice 055): no path to an impassable cell; no camp on sea, lake or peaks; no city on mountains either.
  const terrain = context.terrain
  if (terrain && !isPassableTerrain(terrain)) {
    actions = actions.map(action => action.action && !action.disabledReason ? { ...action, disabledReason: impassableReason(terrain) } : action)
  } else if (terrain) {
    actions = actions.map(action => {
      if (action.action === MovementAction.BASE && !settlement && !action.disabledReason && !isOutpostAllowedTerrain(terrain)) {
        return { ...action, disabledReason: outpostTerrainReason(terrain) }
      }
      if (action.settleOutpostId && !action.disabledReason && !isLivableTerrain(terrain)) {
        return { ...action, disabledReason: cityTerrainReason(terrain) }
      }
      return action
    })
  }

  // « Récupérer » (slice 048) on any known cell with known wreckage, the route location's own cell included.
  if (context.state !== 'unknown' && context.knownWreckage) {
    actions.push(send(MovementAction.COLLECT, 'Récupérer'))
    if (notice === SAME_FACTION_NOTICE || notice === CURRENT_LOCATION_NOTICE) notice = undefined
  }

  // « Vendre à la caravane » (slice 053): on the active caravan's cell, first.
  if (context.caravan && !context.isOrigin) {
    actions.unshift(send(MovementAction.CARAVAN, 'Vendre à la caravane', undefined, 'Premier arrivé, premier servi'))
    if (notice === SAME_FACTION_NOTICE) notice = undefined
  }

  // « Utiliser une relique ici » (slice 050): any cell, one entry per ready cell-target power.
  for (const power of context.relicPowers ?? []) {
    actions.push({
      key: `relic:${power.copy_id}:${power.power_id}`,
      label: RELIC_USE_LABEL,
      hint: `${power.relic_name} — ${power.name}${power.cost ? ` · ${power.cost}` : ''}`,
      relic: power,
    })
  }

  // « Avancer vers… » (slice 064): from a reconnaissance, any passable cell; its own cell only to explore a site there.
  const from = context.fromReconnaissance
  if (from && (!terrain || isPassableTerrain(terrain))) {
    const here = from.coordinates.x === context.coordinates?.x && from.coordinates.y === context.coordinates?.y
    if (!here || context.site) {
      actions.unshift({
        key: 'advance',
        label: context.site ? EXPLORE_SITE_LABEL : ADVANCE_LABEL,
        hint: `Depuis la reconnaissance ${formatCoordinates(from.coordinates)}`,
        advance: { post_id: from.post_id },
      })
    }
  }

  const stale = settlement && context.seenAt ? staleHint(context.seenAt) : undefined
  return { actions: actions.map(withCap), notice, stale }
}

interface MapCellMenuProps {
  coordinates: Coordinates
  /** Cell rectangle in stage pixels, the menu sits next to it. */
  anchor: { x: number; y: number; size: number }
  stage: { width: number; height: number }
  title: string
  actions: MapCellAction[]
  notice?: string
  /** « Vu il y a 3 j : la situation a pu changer » under the title (slice 064). */
  stale?: string
  onAction: (action: MapCellAction) => void
  onDetails: () => void
  onClose: () => void
}

const MENU_GAP = 6

/** In-place menu anchored next to the clicked cell, flipped to stay inside the stage (slice 044). */
export const MapCellMenu: React.FC<MapCellMenuProps> = ({
  coordinates,
  anchor,
  stage,
  title,
  actions,
  notice,
  stale,
  onAction,
  onDetails,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null)
  const [ size, setSize ] = useState({ width: 220, height: 160 })

  // eslint-disable-next-line react-hooks/exhaustive-deps -- measures after every render; the size check stops the loop.
  useLayoutEffect(() => {
    const element = ref.current
    if (element && (element.offsetWidth !== size.width || element.offsetHeight !== size.height)) {
      setSize({ width: element.offsetWidth, height: element.offsetHeight })
    }
  })

  // Focus goes back to the map (or whatever opened the menu) when it closes; Escape closes it. Declared before the
  // first-item focus below, so it records the opener and not that item.
  const onFocusKeyDown = useDialogFocus(ref, {
    onEscape: onClose,
    returnFocusTo: () => document.querySelector<HTMLElement>('.map-stage'),
  })

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus()
  }, [ coordinates.x, coordinates.y ])

  /** Menu keys (WAI-ARIA menu pattern): ↑/↓ move between the enabled items and wrap, Home/End jump, Tab leaves and closes. */
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [])
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    const move = (next: number) => {
      event.preventDefault()
      items[(next + items.length) % items.length]?.focus()
    }
    if (event.key === 'ArrowDown') move(index + 1)
    else if (event.key === 'ArrowUp') move(index < 0 ? items.length - 1 : index - 1)
    else if (event.key === 'Home') move(0)
    else if (event.key === 'End') move(items.length - 1)
    else if (event.key === 'Tab') onClose()
    else onFocusKeyDown(event)
  }

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [ onClose ])

  const right = anchor.x + anchor.size + MENU_GAP
  const left = right + size.width > stage.width ? Math.max(0, anchor.x - MENU_GAP - size.width) : right
  const top = Math.max(0, Math.min(anchor.y, stage.height - size.height))

  const itemClass = 'block w-full cursor-pointer rounded-sm px-3 py-1.5 text-left text-body text-ink hover:bg-chrome-3 focus-visible:bg-chrome-3 disabled:cursor-not-allowed disabled:text-label disabled:hover:bg-transparent'

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={`Actions sur la case ${formatCoordinates(coordinates)}`}
      className="map-cell-menu absolute z-20 w-60 surface-panel border-edge p-1 shadow-lg"
      style={{ left, top }}
      onKeyDown={onKeyDown}
    >
      <p className="m-0 px-3 pb-1 pt-1.5 text-meta text-label">{title}</p>
      {stale && <p className="m-0 px-3 pb-1 text-caption text-amber-dim">{stale}</p>}
      {actions.map(action => (
        <button
          key={action.key}
          type="button"
          role="menuitem"
          className={itemClass}
          disabled={Boolean(action.disabledReason)}
          title={action.disabledReason}
          onClick={() => onAction(action)}
        >
          {action.label}
          {(action.disabledReason ?? action.hint) && <span className="block text-caption text-label">{action.disabledReason ?? action.hint}</span>}
        </button>
      ))}
      {notice && <p className="m-0 px-3 py-1.5 text-meta text-label">{notice}</p>}
      <button
        type="button"
        role="menuitem"
        className={classNames(itemClass, 'border-t border-rust/40 text-amber')}
        onClick={onDetails}
      >
        Détails
      </button>
    </div>
  )
}
