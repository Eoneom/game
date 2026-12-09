import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Coordinates, MovementAction, TechnologyCode, WorldTarget } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { CoordinatesLink } from '#ui/coordinates-link'
import { useNow } from '#hook/now'
import { useGetCity, useListCities } from '#city/hooks'
import { useGetOutpost, useListOutposts } from '#outpost/hooks'
import { useListIncomingMovements, useListMovements, useListTroops, useMovementCapacity } from '#troop/hooks'
import { useListTechnologies } from '#technology/hooks'
import { MovementSendWizard } from '#movement/send'
import { parseMovementSendSearch, SendableAction } from '#movement/send/search'
import { MovementOrigin, usePathNavigate } from '#movement/navigation'
import { Layer } from 'react-konva'
import { factionColor } from '#faction/color'
import { DetailPanel, useShell } from '#ui/shell/detail-panel'
import { cellDetailId, formatDetail, parseCellId, parseSendId, readDetail, sendDetailId } from '#ui/shell/detail'

import { MapCanvas } from '#map/canvas'
import { MapCellAction, MapCellMenu, MapRelicPower, mapCellActions } from '#map/cell-menu'
import { useRelics } from '#relic/hooks'
import { RelicUseConfirm, readyCellPowers } from '#relic/map-use'
import { MapDrawerCell } from '#map/drawer/cell'
import { MapDrawerMovement } from '#map/drawer/movement'
import { MapDrawerTargets } from '#map/drawer/targets'
import { hitTest } from '#map/geometry'
import { CURRENT_LOCATION_RING } from '#map/helper'
import { cellTerrain, isCellKnown } from '#map/relief'
import { FOG_COPY, stateOfCell } from '#map/fog'
import { SightingsLayer } from '#map/layers/sightings'
import { sightingAt } from '#map/sightings'
import { MapDrawerSighting } from '#map/drawer/sighting'
import { useAdvancePost, usePosts } from '#movement/post/hooks'
import { pushRadio } from '#ui/radio/store'
import { MapPath, PathLayer } from '#map/layers/path'
import { MapHoverCard, MapHoverTarget } from '#map/hover-card'
import { useMapView } from '#map/hook/world'
import { cellKey, useCellIntel, useMinimapMarkers, useWorldExploration, useWorldFog, useWorldMarkers, useWorldSightings, useWorldTargets, useWorldTerrain } from '#map/hooks'
import { MarkersLayer } from '#map/layers/markers'
import { MovementsLayer } from '#map/layers/movements'
import { OverlayLayer } from '#map/layers/overlay'
import { SelectionLayer } from '#map/layers/selection'
import { TerrainLayer } from '#map/layers/terrain'
import { MapLegend } from '#map/legend'
import { screenMarkers, settlementsAt } from '#map/markers'
import { isWreckageFresh, useWorldWreckage, wreckageAt } from '#map/wreckage'
import { SitesLayer } from '#map/layers/sites'
import { TerraformLayer } from '#map/layers/terraform'
import { TerritoryLayer } from '#map/layers/territory'
import { useWorldTerritory } from '#territory/hooks'
import { territoryOwnersByCell } from '#territory/borders'
import { siteAt, useWorldSites } from '#expedition/hooks'
import { MapMinimap } from '#map/minimap'
import { EventsLayer } from '#map/layers/events'
import { caravanAt, regionEventsAt, useWorldEvents } from '#world-event/hooks'
import { approachingEventsAt, seedableEventAt } from '#world-event/drift'
import { seedLink } from '#world-event/seed-search'
import { toMapArrows } from '#map/movements'
import { movementTokens, tokenTargets } from '#map/token'
import { combatAttack, terraformedCells } from '#map/overlays'
import { MapLayers, MapSearch, parseLayers, serializeLayers } from '#map/search'
import { MapToolbar } from '#map/toolbar'
import {
  DEFAULT_ZOOM_LEVEL,
  LABEL_MIN_CELL_PX,
  MapPoint,
  cellAtStagePoint,
  centerForVisibleArea,
  panByKey,
  worldToStage,
} from '#map/viewport'

/** Detail panel contents the world draws (slice 057): today's 044 drawer, driven by `detail=`. */
type DrawerState =
  | { kind: 'cell'; coordinates: Coordinates }
  | { kind: 'movement'; id: string; source: 'own' | 'incoming' }
  | { kind: 'send'; key: string; destination: Coordinates; action?: SendableAction }
  | { kind: 'targets' }
  | { kind: 'sighting'; id: string }

/** The map kinds of a `detail` search param, `null` for the others (drawn by the main panel's screen). */
const drawerOfDetail = (detail: string | undefined): DrawerState | null => {
  const ref = readDetail(detail)
  if (!ref) return null
  switch (ref.kind) {
  case 'cell': {
    const coordinates = parseCellId(ref.id)
    return coordinates ? { kind: 'cell', coordinates } : null
  }
  case 'movement':
    return { kind: 'movement', id: ref.id, source: 'own' }
  case 'incoming':
    return { kind: 'movement', id: ref.id, source: 'incoming' }
  case 'send': {
    const send = parseSendId(ref.id)
    return send ? { kind: 'send', key: ref.id, destination: send.destination, action: send.action as SendableAction | undefined } : null
  }
  case 'targets':
    return { kind: 'targets' }
  case 'sighting':
    return { kind: 'sighting', id: ref.id }
  default:
    return null
  }
}

/** The « brouillard est tombé » line was shown in this browser (slice 064). */
const FOG_NOTICE_KEY = 'eoneom.map.fog-notice'

/** URL writes wait for the view to settle (pan end, zoom, minimap drag). */
const URL_WRITE_DELAY_MS = 300

const sameCell = (a: Coordinates | null | undefined, b: Coordinates | null | undefined): boolean =>
  Boolean(a && b && a.x === b.x && a.y === b.y)

interface MapPageProps {
  origin: MovementOrigin
  search: MapSearch
  /** Replaces the route search params (no history entry). */
  onSearchChange: (patch: Partial<MapSearch>) => void
  /** `detail=<kind>:<id>` of the shell (slice 057); the map kinds open the detail panel. */
  detail?: string
  /** Opens (`kind:id`), replaces or closes (`undefined`) the detail panel. */
  onDetailChange: (detail: string | undefined) => void
}

/**
 * The world (slices 044, 057): the Konva stage fills the shell behind the panels, with a floating toolbar strip at the
 * top-left, the legend and the minimap at the bottom-left. Map clicks open the detail panel. Reads `x`, `y`, `zoom`,
 * `layers` and `detail` from the URL.
 */
export const MapPage: React.FC<MapPageProps> = ({ origin, search, onSearchChange, detail, onDetailChange }) => {
  const { data: city } = useGetCity(origin.kind === 'city' ? origin.id : undefined)
  const { data: outpost } = useGetOutpost(origin.kind === 'outpost' ? origin.id : undefined)
  // The world stays mounted across location switches (slice 057): keep the last home while the next one loads.
  const lastHome = useRef<Coordinates | null>(null)
  const home = city?.coordinates ?? outpost?.coordinates ?? lastHome.current
  lastHome.current = home

  if (!home) {
    return <div className="map-root absolute inset-0 flex items-center justify-center text-body text-label">Chargement de la carte…</div>
  }
  return (
    <MapWorkspace
      origin={origin}
      home={home}
      search={search}
      onSearchChange={onSearchChange}
      detail={detail}
      onDetailChange={onDetailChange}
    />
  )
}

const MapWorkspace: React.FC<MapPageProps & { home: Coordinates }> = ({ origin, home, search, onSearchChange, detail, onDetailChange }) => {
  const navigate = usePathNavigate()
  const focus = search.x !== undefined && search.y !== undefined ? { x: search.x, y: search.y } : null
  const { view, stage, zoom, panTo, zoomTo, jumpTo: jumpToCenter, resize } = useMapView({ center: focus ?? home, zoom: search.zoom })
  const layers = parseLayers(search.layers)
  const now = useNow(30_000)
  // Panels cover the left of the world (dock side): jumps centre the target in the part left visible (slice 057).
  const occludedLeft = useShell()?.occludedLeft ?? 0
  const jumpTo = (target: Coordinates, level?: typeof zoom) =>
    jumpToCenter(centerForVisibleArea(target, level ?? zoom, stage, occludedLeft), level)

  const [ selected, setSelected ] = useState<Coordinates | null>(focus)
  const [ menuOpen, setMenuOpen ] = useState(false)
  const drawer = useMemo(() => drawerOfDetail(detail), [ detail ])
  const setDrawer = (next: DrawerState | null) => {
    if (!next) onDetailChange(undefined)
    else if (next.kind === 'cell') onDetailChange(formatDetail('cell', cellDetailId(next.coordinates)))
    else if (next.kind === 'movement') onDetailChange(formatDetail(next.source === 'own' ? 'movement' : 'incoming', next.id))
    else if (next.kind === 'send') onDetailChange(formatDetail('send', sendDetailId(next.destination, next.action)))
    else if (next.kind === 'sighting') onDetailChange(formatDetail('sighting', next.id))
    else onDetailChange(formatDetail('targets'))
  }
  const [ hover, setHover ] = useState<MapHoverTarget | null>(null)
  const [ pulseToken, setPulseToken ] = useState(focus ? 1 : 0)
  const interacted = useRef(false)
  const lastWritten = useRef<{ x?: number; y?: number }>({ x: search.x, y: search.y })

  const { data: grid } = useWorldTerrain()
  // The planned route of the send wizard in the drawer (slice 055).
  const [ plannedPath, setPlannedPath ] = useState<[number, number][] | null>(null)
  const terrainAt = (coordinates: Coordinates) => cellTerrain(grid, coordinates)
  const { data: exploration } = useWorldExploration()
  // The fog (slice 064): what the viewer's side sees now, foreign troops in view, own reconnaissances.
  const { data: fog } = useWorldFog()
  const vision = fog?.vision_sources
  const { data: sightings } = useWorldSightings()
  const { data: reconnaissances } = usePosts()
  const advance = useAdvancePost()
  const stateAt = (coordinates: Coordinates) => grid
    ? stateOfCell({ coordinates, known: isCellKnown(grid, coordinates), sources: vision })
    : 'in_view' as const
  // « Avancer vers… » mode: the reconnaissance named by `from`, while it still exists.
  const advanceFrom = useMemo(
    () => (search.from ? reconnaissances?.find(post => post.id === search.from) ?? null : null),
    [ search.from, reconnaissances ]
  )
  const mapPosts = useMemo(() => (reconnaissances ?? []).map(post => ({
    id: post.id,
    coordinates: post.coordinates,
    count: post.troops.reduce((sum, troop) => sum + troop.count, 0),
    kind: post.kind,
    stance: post.stance,
  })), [ reconnaissances ])
  const { data: markers } = useWorldMarkers(stage.height > 0 ? view.range : null)
  // Slice 065: the claimed cells around the view, for the layer, the hover card, the drawer and the cell menu.
  const { data: territory } = useWorldTerritory(stage.height > 0 ? view.range : null)
  const territoryOwners = useMemo(() => territoryOwnersByCell(territory), [ territory ])
  const territoryAt = (coordinates: Coordinates) => territoryOwners.get(cellKey(coordinates)) ?? null
  const { data: worldMarkers } = useMinimapMarkers()
  const { data: ownMovements } = useListMovements()
  const { data: incoming } = useListIncomingMovements()
  const { data: capacity } = useMovementCapacity()
  const { data: technologies } = useListTechnologies()
  const { data: cities } = useListCities()
  const { data: outposts } = useListOutposts()
  const { data: troops } = useListTroops(origin.kind === 'city' ? { cityId: origin.id } : { outpostId: origin.id })
  const { data: knownWreckage } = useWorldWreckage()
  const { data: sites } = useWorldSites()
  const { data: worldEvents } = useWorldEvents()
  const targetsQuery = useWorldTargets(layers.targets)
  const targets = layers.targets ? targetsQuery.data?.targets ?? null : null

  const espionageLevel = technologies?.technologies.find(technology => technology.code === TechnologyCode.ESPIONAGE)?.level ?? 0
  const meteorologyLevel = technologies?.technologies.find(technology => technology.code === TechnologyCode.METEOROLOGY)?.level ?? 0
  const attack = useMemo(() => combatAttack((troops ?? []).map(troop => ({
    code: troop.code,
    count: Math.max(0, troop.count - (troop.exchange_reserved ?? 0) - (troop.route_reserved ?? 0)),
  }))), [ troops ])

  const { arrows, rings } = useMemo(() => toMapArrows({ own: ownMovements ?? [], incoming: incoming ?? [] }), [ ownMovements, incoming ])
  // « Mouvements » toggles own movements; incoming attacks stay visible (Détection decides what they show).
  const shownArrows = useMemo(
    () => (layers.movements ? arrows : arrows.filter(arrow => arrow.source === 'incoming')),
    [ arrows, layers.movements ]
  )

  const current = useMemo(() => ({ kind: origin.kind, id: origin.id }), [ origin.kind, origin.id ])
  const screen = useMemo(() => screenMarkers({
    cities: markers?.cities ?? [],
    outposts: markers?.outposts ?? [],
    view,
    current,
  }), [ markers, view, current ])
  const occupied = useMemo(() => [ ...(markers?.cities ?? []), ...(markers?.outposts ?? []) ].map(entry => entry.coordinates), [ markers ])
  // Slice 060: explored cells raised by terraforming get a mark.
  const terraformed = useMemo(() => terraformedCells(exploration), [ exploration ])
  // « Épaves » markers (slice 048): only cells the viewer knows of, solid when seen < 24 h ago or visible.
  const wreckageMarkers = useMemo(() => layers.wreckage
    ? [ ...(knownWreckage?.values() ?? []) ].map(entry => ({ coordinates: { x: entry.x, y: entry.y }, fresh: isWreckageFresh(entry, now) }))
    : null, [ knownWreckage, layers.wreckage, now ])

  // « Sites » (slice 049): every visible site; the minimap shows the private ones.
  const shownSites = useMemo(() => layers.sites ? [ ...(sites?.values() ?? []) ] : [], [ sites, layers.sites ])
  const privateSites = useMemo(() => [ ...(sites?.values() ?? []) ]
    .filter(site => site.kind === 'trace' || site.kind === 'dig')
    .map(site => site.coordinates), [ sites ])

  // « Événements » (slice 053): announced and active regions and points; the minimap always shows them.
  const currentEvents = useMemo(() => worldEvents?.current ?? [], [ worldEvents ])
  const shownEvents = layers.events ? currentEvents : []
  const eventRegions = useMemo(() => currentEvents.filter(event => event.region), [ currentEvents ])
  const eventPoints = useMemo(() => currentEvents.flatMap(event => event.point && !event.region ? [ event.point ] : []), [ currentEvents ])

  // Landing (slice 057): the home cell in the middle of the part of the world the panels leave visible.
  const landed = useRef(Boolean(focus))
  useEffect(() => {
    if (landed.current || stage.height === 0) return
    landed.current = true
    jumpTo(home)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lands once, when the stage first has a height.
  }, [ stage.height ])

  // « Le brouillard est tombé » (slice 064 §13): once for the players of the alpha, remembered by this browser.
  useEffect(() => {
    if (!fog?.fog_notice) return
    try {
      if (window.localStorage.getItem(FOG_NOTICE_KEY) === '1') return
      window.localStorage.setItem(FOG_NOTICE_KEY, '1')
    } catch {
      // Blocked storage: the line shows on each visit, which is harmless.
    }
    pushRadio({ id: 'fog-notice', channel: 'monde', text: FOG_COPY.notice })
  }, [ fog?.fog_notice ])

  // A cell opened in the detail panel stays visible: when the panels cover it, the map recentres on it (§1).
  const detailCell = drawer?.kind === 'cell' ? drawer.coordinates : null
  useEffect(() => {
    if (!detailCell || stage.width === 0) return
    const { px } = worldToStage(detailCell, view)
    if (px > occludedLeft + view.cellSize && px < stage.width - view.cellSize) return
    interacted.current = true
    jumpTo(detailCell)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recentres when another cell opens or the panels move, not when the view pans.
  }, [ detailCell?.x, detailCell?.y, occludedLeft ])

  // URL: x, y, zoom once the view settles after a player action; layers at once.
  useEffect(() => {
    if (!interacted.current || stage.height === 0) return
    const timer = setTimeout(() => {
      const x = Math.round(view.center.x)
      const y = Math.round(view.center.y)
      lastWritten.current = { x, y }
      onSearchChange({ x, y, zoom: zoom === DEFAULT_ZOOM_LEVEL ? undefined : zoom })
    }, URL_WRITE_DELAY_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- writes the URL when the view settles, not when the stage or the callback changes.
  }, [ view.center.x, view.center.y, zoom ])

  // External focus (alliance links while the map is open): centre and select the cell.
  useEffect(() => {
    if (search.x === undefined || search.y === undefined) return
    if (search.x === lastWritten.current.x && search.y === lastWritten.current.y) return
    lastWritten.current = { x: search.x, y: search.y }
    const target = { x: search.x, y: search.y }
    jumpTo(target)
    setSelected(target)
    setPulseToken(token => token + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follows the URL coordinates only.
  }, [ search.x, search.y ])

  const navigateView = useCallback(<A extends unknown[]>(action: (...args: A) => void) => (...args: A) => {
    interacted.current = true
    action(...args)
  }, [])

  const goTo = (target: Coordinates) => {
    interacted.current = true
    jumpTo(target)
    setSelected(target)
    setMenuOpen(false)
    setPulseToken(token => token + 1)
  }

  const setLayers = (next: MapLayers) => {
    onSearchChange({ layers: serializeLayers(next) })
    if (next.targets && !layers.targets && !detail) setDrawer({ kind: 'targets' })
    if (!next.targets && drawer?.kind === 'targets') setDrawer(null)
  }

  const closeDrawer = () => {
    setDrawer(null)
    setSelected(null)
    setMenuOpen(false)
  }

  const tokensAt = (at: number) => movementTokens({ arrows: shownArrows, view, stage, now: at })

  const pick = (point: { px: number; py: number }): MapHoverTarget | null => {
    const hit = hitTest({ point: { x: point.px, y: point.py }, segments: tokenTargets(tokensAt(Date.now())), markers: screen })
    if (hit.kind === 'movement') {
      const arrow = shownArrows.find(entry => entry.id === hit.id)
      if (arrow) return { kind: 'movement', coordinates: arrow.destination, arrow }
    }
    if (hit.kind === 'marker') return { kind: 'marker', coordinates: hit.marker.coordinates, marker: hit.marker }
    const cell = cellAtStagePoint(point.px, point.py, view)
    return cell ? { kind: 'cell', coordinates: cell } : null
  }

  const hoverKey = (target: MapHoverTarget | null): string => {
    if (!target) return ''
    if (target.kind === 'movement') return `movement-${target.arrow.id}`
    if (target.kind === 'marker') return target.marker.key
    return `cell-${cellKey(target.coordinates)}`
  }

  const onHover = (point: { px: number; py: number } | null) => {
    const next = point ? pick(point) : null
    setHover(previous => hoverKey(previous) === hoverKey(next) ? previous : next)
  }

  const onClick = (point: { px: number; py: number }) => {
    // Slice 068: a foreign movement in view opens its card (« Intercepter », or why not).
    const sighting = sightingAt({ point, sightings: sightings?.movements ?? [], view, now: Date.now() })
    if (sighting) {
      setMenuOpen(false)
      setSelected(null)
      setDrawer({ kind: 'sighting', id: sighting.id })
      return
    }
    const target = pick(point)
    if (!target) return
    if (target.kind === 'movement') {
      setMenuOpen(false)
      setSelected(null)
      setDrawer({ kind: 'movement', id: target.arrow.id, source: target.arrow.source })
      return
    }
    setSelected(target.coordinates)
    setMenuOpen(true)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const panned = panByKey(view.center, event.key, event.shiftKey)
    if (panned) {
      event.preventDefault()
      interacted.current = true
      panTo(panned)
      return
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      navigateView(zoomTo)(zoom - 1)
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault()
      navigateView(zoomTo)(zoom + 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      // Keyboard path to the cell menu: the selected cell (« Aller à », search, an alliance link), else the centre.
      event.preventDefault()
      const target = selected ?? { x: Math.round(view.center.x), y: Math.round(view.center.y) }
      setSelected(target)
      setMenuOpen(true)
    } else if (event.key === 'Escape') {
      // Handled here: the shell's Escape (detail, then main panel) skips prevented events (slice 057).
      if (menuOpen || drawer || selected || advanceFrom) event.preventDefault()
      if (menuOpen) setMenuOpen(false)
      else if (drawer) closeDrawer()
      else if (selected) setSelected(null)
      else if (advanceFrom) onSearchChange({ from: undefined })
    }
  }

  const openWizard = (destination: Coordinates, action: SendableAction) => {
    setMenuOpen(false)
    setSelected(destination)
    setDrawer({ kind: 'send', key: sendDetailId(destination, action), destination, action })
  }

  // Slice 050: cell-target relic powers ready now, and the confirmation of one used on a cell.
  const { data: relics } = useRelics()
  const relicPowers = readyCellPowers(relics, now)
  const [ relicUse, setRelicUse ] = useState<{ power: MapRelicPower, coordinates: Coordinates } | null>(null)

  const cellContext = (coordinates: Coordinates) => {
    const { city: cityMarker, outpost: outpostMarker } = settlementsAt(coordinates, markers)
    const marker = cityMarker ?? outpostMarker
    const result = mapCellActions({
      state: stateAt(coordinates),
      coordinates,
      seenAt: marker?.seen_at ?? null,
      fromReconnaissance: advanceFrom ? { post_id: advanceFrom.id, coordinates: advanceFrom.coordinates } : null,
      city: cityMarker,
      outpost: outpostMarker,
      isOrigin: sameCell(coordinates, home),
      espionageLevel,
      knownWreckage: Boolean(wreckageAt(knownWreckage, coordinates)),
      site: siteAt(sites, coordinates) ?? null,
      relicPowers,
      caravan: Boolean(caravanAt(currentEvents, coordinates)),
      terrain: terrainAt(coordinates)?.terrain,
      territory: territoryAt(coordinates),
      seedableEventId: meteorologyLevel >= 1 ? seedableEventAt(currentEvents, coordinates, now)?.id ?? null : null,
      movementCapacity: capacity,
      outpostCapacity: outposts ? { count: outposts.outposts.length, limit: outposts.count_limit } : undefined,
    })
    return { ...result, city: cityMarker, outpost: outpostMarker }
  }

  const runAction = (coordinates: Coordinates) => (action: MapCellAction) => {
    if (action.advance) {
      setMenuOpen(false)
      advance.mutate(
        { post_id: action.advance.post_id, destination: coordinates },
        { onSuccess: () => onSearchChange({ from: undefined }) }
      )
      return
    }
    if (action.relic) {
      setMenuOpen(false)
      setRelicUse({ power: action.relic, coordinates })
      return
    }
    if (action.settleOutpostId) {
      navigate({ to: `/outpost/${action.settleOutpostId}` })
      return
    }
    if (action.seed) {
      setMenuOpen(false)
      navigate(seedLink(action.seed.world_event_id, action.seed.target))
      return
    }
    if (action.action) openWizard(coordinates, action.action)
  }

  const targetAt = (coordinates: Coordinates): WorldTarget | undefined =>
    targetsQuery.data?.targets.find(target => sameCell(target.coordinates, coordinates))

  const drawerCell = drawer?.kind === 'cell' ? drawer.coordinates : null
  const drawerContext = drawerCell ? cellContext(drawerCell) : null
  const drawerRelation = (drawerContext?.city ?? drawerContext?.outpost)?.relation
  const drawerHostile = drawerRelation === 'enemy' || drawerRelation === 'system'
  const listedIntel = drawerCell ? targetAt(drawerCell) : undefined
  const cellIntel = useCellIntel(drawerCell && drawerHostile && !listedIntel ? drawerCell : null)


  const menuContext = menuOpen && selected ? cellContext(selected) : null

  const ownLocations = useMemo(() => [
    ...(cities?.cities ?? []).map(entry => entry.coordinates),
    ...(outposts?.outposts ?? []).map(entry => entry.coordinates),
  ], [ cities, outposts ])
  const allied = useMemo(() => [ ...(worldMarkers?.cities ?? []), ...(worldMarkers?.outposts ?? []) ]
    .filter(entry => entry.relation === 'ally')
    .map(entry => entry.coordinates), [ worldMarkers ])
  const threatened = useMemo(() => (incoming ?? []).map(attack => attack.target.coordinates), [ incoming ])

  const cellRect = (coordinates: Coordinates) => {
    const { px, py } = worldToStage({ x: coordinates.x - 0.5, y: coordinates.y + 0.5 }, view)
    return { x: px, y: py, size: view.cellSize }
  }

  const hoverAnchor = (() => {
    if (!hover) return null
    if (hover.kind === 'movement') {
      const token = tokensAt(Date.now()).find(entry => entry.id === hover.arrow.id)
      return token ? { x: token.position.x + 10, y: token.position.y } : null
    }
    const rect = cellRect(hover.coordinates)
    return { x: rect.x + rect.size, y: rect.y }
  })()

  let drawerTitle = ''
  let drawerContent: React.ReactNode = null
  if (drawer?.kind === 'cell' && drawerContext) {
    drawerTitle = `Case ${formatCoordinates(drawer.coordinates)}`
    drawerContent = (
      <MapDrawerCell
        coordinates={drawer.coordinates}
        terrain={terrainAt(drawer.coordinates)}
        explored={exploration?.get(cellKey(drawer.coordinates))}
        state={stateAt(drawer.coordinates)}
        stale={drawerContext.stale}
        metric={layers.terrain}
        city={drawerContext.city}
        outpost={drawerContext.outpost}
        intel={listedIntel ? listedIntel.intel : cellIntel.data}
        attack={attack}
        wreckage={wreckageAt(knownWreckage, drawer.coordinates)}
        site={siteAt(sites, drawer.coordinates)}
        territory={territoryAt(drawer.coordinates)}
        now={now}
        actions={drawerContext.actions}
        notice={drawerContext.notice}
        onAction={runAction(drawer.coordinates)}
      />
    )
  } else if (drawer?.kind === 'movement') {
    drawerTitle = drawer.source === 'own' ? 'Mouvement' : 'Attaque entrante'
    drawerContent = <MapDrawerMovement origin={origin} movementId={drawer.id} source={drawer.source} incoming={incoming} />
  } else if (drawer?.kind === 'send') {
    drawerTitle = 'Envoyer des troupes'
    drawerContent = (
      <MapSendWizard
        key={drawer.key}
        origin={origin}
        destination={drawer.destination}
        action={drawer.action}
        onSent={movementId => setDrawer({ kind: 'movement', id: movementId, source: 'own' })}
        onCancel={closeDrawer}
        onRouteChange={setPlannedPath}
      />
    )
  } else if (drawer?.kind === 'sighting') {
    drawerTitle = 'Troupes en marche'
    drawerContent = <MapDrawerSighting origin={origin} sighting={sightings?.movements.find(entry => entry.id === drawer.id)} />
  } else if (drawer?.kind === 'targets') {
    drawerTitle = 'Cibles et menaces'
    drawerContent = (
      <MapDrawerTargets
        targets={targetsQuery.data?.targets}
        loading={targetsQuery.isPending}
        radius={targetsQuery.data?.radius ?? 15}
        attack={attack}
        now={now}
        espionageLevel={espionageLevel}
        onView={target => goTo(target.coordinates)}
        onSpy={target => openWizard(target.coordinates, MovementAction.SPY)}
        onAttack={target => openWizard(target.coordinates, MovementAction.ATTACK)}
      />
    )
  }

  // The wizard's planned route (slice 055); movement routes are drawn ahead of their tokens only (slice 057).
  const routes: MapPath[] = drawer?.kind === 'send' && plannedPath
    ? [ { key: 'planned', points: plannedPath, color: '#ffe27a', dashed: true } ]
    : []

  const hoverIntel = hover?.kind === 'marker' && layers.targets
    ? targetAt(hover.coordinates)?.intel ?? null
    : undefined

  return (
    <div className="map-root absolute inset-0">
      <h1 className="sr-only">Carte du monde</h1>
      <MapToolbar
        style={{ maxWidth: `calc(100% - ${occludedLeft + 24}px)` }}
        zoom={zoom}
        rows={view.rows}
        columns={view.columns}
        onZoom={navigateView(zoomTo)}
        onGoTo={goTo}
        onRecenter={() => {
          interacted.current = true
          jumpTo(home, DEFAULT_ZOOM_LEVEL)
          setSelected(null)
          setMenuOpen(false)
        }}
        layers={layers}
        onLayersChange={setLayers}
        onShowTargets={layers.targets && drawer?.kind !== 'targets' ? () => setDrawer({ kind: 'targets' }) : null}
        center={{ x: Math.round(view.center.x), y: Math.round(view.center.y) }}
      />
      <div className="absolute inset-0 overflow-hidden bg-chrome">
        <div className="relative h-full w-full">
          <MapCanvas
            view={view}
            onResize={resize}
            onPan={navigateView(panTo)}
            onPanEnd={navigateView((center: MapPoint) => panTo(center))}
            onWheelZoom={(direction, point) => navigateView(zoomTo)(zoom - direction, point)}
            onPointerClick={onClick}
            onPointerHover={onHover}
            onKeyDown={onKeyDown}
          >
            {/* Five Konva layers at most (one canvas each): static terrain, world events (5 s, texture ≤ 4 fps, slice 071), the scene, movements (1 Hz), UI. */}
            <Layer listening={false}>
              <TerrainLayer view={view} grid={grid} vision={vision} />
            </Layer>
            <EventsLayer view={view} events={shownEvents} />
            <Layer listening={false}>
              <OverlayLayer
                view={view}
                metric={layers.terrain}
                exploration={exploration}
                occupied={occupied}
                showValues={zoom <= 3}
                targets={targets}
                wreckage={wreckageMarkers}
                now={now}
              />
              {layers.territory && <TerritoryLayer view={view} territory={territory} zoom={zoom} />}
              <SitesLayer view={view} sites={shownSites} showPips={zoom <= 4} />
              <TerraformLayer view={view} cells={terraformed} />
              <PathLayer view={view} paths={routes} />
              <SightingsLayer
                view={view}
                stacks={sightings?.stacks ?? []}
                posts={mapPosts}
                ownColor={markers ? factionColor(markers.viewer.faction_code) : CURRENT_LOCATION_RING}
              />
              <MarkersLayer markers={screen} showLabels={view.cellSize >= LABEL_MIN_CELL_PX} />
            </Layer>
            <MovementsLayer
              view={view}
              stage={stage}
              arrows={shownArrows}
              rings={rings}
              showAllEta={zoom <= 4}
              hoveredId={hover?.kind === 'movement' ? hover.arrow.id : null}
              selectedId={drawer?.kind === 'movement' ? drawer.id : null}
              ownColor={markers ? factionColor(markers.viewer.faction_code) : CURRENT_LOCATION_RING}
              sightings={sightings?.movements}
            />
            <SelectionLayer
              view={view}
              hovered={hover && hover.kind !== 'movement' ? hover.coordinates : null}
              selected={selected}
              pulseToken={pulseToken}
            />
          </MapCanvas>
          {hover && hoverAnchor && !menuOpen && (
            <MapHoverCard
              target={hover}
              anchor={hoverAnchor}
              stage={stage}
              terrain={terrainAt(hover.coordinates)}
              explored={exploration?.get(cellKey(hover.coordinates))}
              territory={hover.kind === 'movement' ? null : territoryAt(hover.coordinates)}
              state={stateAt(hover.coordinates)}
              intel={hoverIntel}
              wreckage={hover.kind === 'movement' ? undefined : wreckageAt(knownWreckage, hover.coordinates)}
              site={hover.kind === 'cell' && layers.sites ? siteAt(sites, hover.coordinates) : undefined}
              events={hover.kind === 'cell' && layers.events
                ? shownEvents.filter(event => sameCell(event.point, hover.coordinates)).concat(regionEventsAt(shownEvents, hover.coordinates, now))
                : undefined}
              approachingEvents={hover.kind === 'cell' && layers.events ? approachingEventsAt(shownEvents, hover.coordinates, now) : undefined}
              now={now}
            />
          )}
          {relicUse && (
            <RelicUseConfirm power={relicUse.power} coordinates={relicUse.coordinates} onClose={() => setRelicUse(null)} />
          )}
          {menuContext && selected && (
            <MapCellMenu
              coordinates={selected}
              anchor={cellRect(selected)}
              stage={stage}
              title={menuTitle(selected, menuContext.city?.name ?? null, menuContext.outpost ? 'Avant-poste' : null)}
              actions={menuContext.actions}
              notice={menuContext.notice}
              stale={menuContext.stale}
              onAction={runAction(selected)}
              onDetails={() => {
                setMenuOpen(false)
                setDrawer({ kind: 'cell', coordinates: selected })
              }}
              onClose={() => setMenuOpen(false)}
            />
          )}
          <div className="pointer-events-none absolute bottom-2 right-2 z-10 flex max-h-[calc(100%-5rem)] flex-col items-end gap-2 [&>*]:pointer-events-auto">
            <MapLegend layers={layers} />
            <MapMinimap
              view={view}
              grid={grid}
              vision={vision}
              own={ownLocations}
              allied={allied}
              threatened={threatened}
              privateSites={privateSites}
              eventRegions={eventRegions}
              eventPoints={eventPoints}
              onRecenter={navigateView(panTo)}
            />
          </div>
        </div>
      </div>
      {advanceFrom && (
        <div role="status" className="pointer-events-auto absolute left-1/2 top-14 z-10 flex -translate-x-1/2 items-center gap-3 frame frame--compact px-3 py-1.5 text-meta text-ink">
          <span>Avancer vers… : choisissez une case pour vos éclaireurs en <CoordinatesLink coordinates={advanceFrom.coordinates} centreOnly /></span>
          <button type="button" className="cursor-pointer text-amber hover:text-ink" onClick={() => onSearchChange({ from: undefined })}>Annuler</button>
        </div>
      )}
      {drawer && drawerContent && (
        <DetailPanel title={drawerTitle} onClose={closeDrawer}>{drawerContent}</DetailPanel>
      )}
    </div>
  )
}

/** The send wizard (045) in the detail panel, started from the map: its state lives here, the destination in the URL. */
const MapSendWizard: React.FC<{
  origin: MovementOrigin
  destination: Coordinates
  action?: SendableAction
  onSent: (movementId: string) => void
  onCancel: () => void
  onRouteChange: (path: [number, number][] | null) => void
}> = ({ origin, destination, action, onSent, onCancel, onRouteChange }) => {
  const [ state, setState ] = useState(() => parseMovementSendSearch({ step: 'ordre', x: destination.x, y: destination.y, action }))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- clears the route once, on unmount.
  useEffect(() => () => onRouteChange(null), [])
  return (
    <MovementSendWizard
      origin={origin}
      state={state}
      onStateChange={setState}
      onSent={onSent}
      onCancel={onCancel}
      layout="drawer"
      onRouteChange={onRouteChange}
    />
  )
}

const menuTitle = (coordinates: Coordinates, cityName: string | null, outpostName: string | null): string =>
  [ cityName ?? outpostName, formatCoordinates(coordinates) ].filter(Boolean).join(' ')
