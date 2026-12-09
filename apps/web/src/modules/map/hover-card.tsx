import React from 'react'
import { CellState, Coordinates, WorldEventView, WorldSite, WorldTargetIntel, WorldWreckageKnowledge } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
import { allianceDisplayName } from '#alliance/translations'
import { FactionTranslations } from '#faction/translations'
import { MovementActionLabels } from '#movement/translations'
import { RELATION_NAMES } from '#map/helper'
import { CellTerrain, terrainDescription, terrainLabel } from '#map/relief'
import { ScreenMarker, outpostLabel } from '#map/markers'
import { MapArrow, formatCountdown } from '#map/movements'
import { ExploredCell, formatCoefficient } from '#map/overlays'
import { formatGameTime } from '#ui/game-time'
import { wreckageHoverLine } from '#map/wreckage'
import { siteLines } from '#expedition/translations'
import { clearingContains, clearingHoverLine, worldEventHoverLine } from '#world-event/map'
import { cellDriftLine, driftLine } from '#world-event/drift'
import { worldEventName } from '#world-event/translations'
import { improvementLine } from '#terraform/format'
import { ResourceIcon, type ResourceKey } from '#ui/resource/resources'
import { FOG_COPY, seenLabel } from '#map/fog'
import { type TerritoryOwnerLike, territoryLine } from '#territory/format'
import { immunityText } from '#occupation/format'

/** The resource icon in front of a coefficient (the group carries the names). */
const CoefficientIcon: React.FC<{ resource: ResourceKey }> = ({ resource }) => (
  <span aria-hidden className="inline-flex align-[-0.15em] text-label [&_svg]:h-[1.1em] [&_svg]:w-[1.1em]"><ResourceIcon resource={resource} /></span>
)

export type MapHoverTarget =
  | { kind: 'cell'; coordinates: Coordinates }
  | { kind: 'marker'; coordinates: Coordinates; marker: ScreenMarker }
  | { kind: 'movement'; coordinates: Coordinates; arrow: MapArrow }

interface Props {
  target: MapHoverTarget
  /** Stage pixel the card is anchored to (top-right corner of the cell). */
  anchor: { x: number; y: number }
  stage: { width: number; height: number }
  /** Terrain, altitude and features of the hovered cell (slice 055). */
  terrain: CellTerrain | undefined
  explored: ExploredCell | undefined
  /** Spy report of the hovered settlement, while the targets overlay is on. */
  intel: WorldTargetIntel | null | undefined
  /** Wreckage the viewer knows of on the hovered cell (slice 048). */
  wreckage?: WorldWreckageKnowledge
  /** The site visible to the viewer on the hovered cell (slice 049). */
  site?: WorldSite
  /** World events over the hovered cell (slice 053). */
  events?: WorldEventView[]
  /** Drifting clouds whose track passes over the hovered cell later (slice 071). */
  approachingEvents?: WorldEventView[]
  /** Inconnu, Cartographié or En vue (slice 064); absent = known and in view. */
  state?: CellState
  /** Who claims the hovered cell, as the viewer may see it (slice 065); `null` when free. */
  territory?: TerritoryOwnerLike | null
  now: number
}

const CARD_WIDTH = 256

/** HTML tooltip of the map (slice 044): settlement, movement or empty cell. */
/** « Cartographiée » / « En vue » under the terrain of a known cell (slice 064). */
const STATE_LINE: Record<Exclude<CellState, 'unknown'>, string> = {
  mapped: 'Cartographiée : hors de vue',
  in_view: FOG_COPY.state.in_view,
}

/** The event lines of a cell (slices 053, 071): name, effect and time left, then the drift and when it leaves or reaches the cell; a Trouée over the cell (slice 076). */
const EventLines: React.FC<{ events: WorldEventView[], approaching: WorldEventView[], cell: Coordinates, now: number }> = ({ events, approaching, cell, now }) => (
  <>
    {events.map(event => (
      <React.Fragment key={event.id}>
        <p className="m-0 text-amber">{worldEventHoverLine(event, now)}</p>
        {driftLine(event) && <p className="m-0 text-amber-dim">{driftLine(event)}</p>}
        {cellDriftLine(event, cell, now) && <p className="m-0 text-amber-dim">{cellDriftLine(event, cell, now)}</p>}
        {(event.clearings ?? []).filter(clearing => clearingContains(clearing, cell, now)).map(clearing => (
          <p key={clearing.id} className="m-0 text-ink">{clearingHoverLine(clearing, now)}</p>
        ))}
      </React.Fragment>
    ))}
    {approaching.map(event => (
      <p key={event.id} className="m-0 text-amber-dim">{worldEventName(event)} — {cellDriftLine(event, cell, now)}</p>
    ))}
  </>
)

export const MapHoverCard: React.FC<Props> = ({ target, anchor, stage, terrain, explored, intel, wreckage, site, events = [], approachingEvents = [], state = 'in_view', territory = null, now }) => {
  const left = anchor.x + 8 + CARD_WIDTH > stage.width ? Math.max(0, anchor.x - CARD_WIDTH - 8) : anchor.x + 8
  const top = Math.max(0, Math.min(anchor.y, stage.height - 140))
  const coordinates = formatCoordinates(target.coordinates)

  let content: React.ReactNode
  if (target.kind === 'marker') {
    const { marker } = target
    const name = marker.kind === 'city' ? marker.marker.name : outpostLabel(marker.marker.type)
    content = (
      <>
        <p className="m-0 text-body font-semibold text-ink">{allianceDisplayName(name, marker.marker.alliance_tag)}</p>
        <p className="m-0">{allianceDisplayName(marker.marker.owner_name, marker.marker.alliance_tag)}</p>
        <p className="m-0">{FactionTranslations[marker.marker.faction_code].name} · {RELATION_NAMES[marker.relation]}</p>
        <p className="m-0 font-mono tabular-nums">{coordinates}</p>
        {marker.marker.seen_at !== null && (
          <p className="m-0 text-amber-dim">{marker.kind === 'city' ? 'Ville' : 'Avant-poste'} {seenLabel(marker.marker.seen_at, now)}</p>
        )}
        {marker.marker.occupation && <p className="m-0 text-danger">Occupée par {marker.marker.occupation.occupier_name}</p>}
        {!marker.marker.occupation && marker.marker.occupation_immune_until && marker.marker.occupation_immune_until > now && (
          <p className="m-0 text-terminal">{immunityText(marker.marker.occupation_immune_until)}</p>
        )}
        {territoryLine(territory) && <p className="m-0 text-amber-dim">{territoryLine(territory)}</p>}
        {intel !== undefined && (
          <p className="m-0">{intel ? `Rapport d'espionnage : ${formatGameTime(intel.recorded_at, now)}` : 'Aucun rapport d\'espionnage'}</p>
        )}
        {improvementLine(explored?.improvement) && <p className="m-0 text-terminal">{improvementLine(explored?.improvement)}</p>}
        {wreckage && <p className="m-0 text-amber-dim">{wreckageHoverLine(wreckage, now)}</p>}
      </>
    )
  } else if (target.kind === 'movement') {
    const { arrow } = target
    const label = arrow.style === 'incoming' ? 'Attaque entrante' : MovementActionLabels[arrow.style]
    content = (
      <>
        <p className="m-0 text-body font-semibold text-ink">{label}</p>
        <p className="m-0">
          {formatCoordinates(arrow.origin)} → {formatCoordinates(arrow.destination)}
        </p>
        <p className="m-0 font-mono tabular-nums">
          {arrow.inBattle ? 'En bataille' : arrow.onSite ? 'Sur site : en attente d\'ordres' : `Arrivée dans ${formatCountdown((arrow.arrive_at - now) / 1000)}`}
        </p>
      </>
    )
  } else if (state === 'unknown') {
    // Inconnu (slice 064): no terrain, no coefficient; public announcements and visible sites only.
    content = (
      <>
        <p className="m-0 font-mono text-body tabular-nums text-ink">{coordinates}</p>
        <p className="m-0 text-ink">{FOG_COPY.unknownCell}</p>
        <p className="m-0">{FOG_COPY.unknownHint}</p>
        {territoryLine(territory) && <p className="m-0 text-amber-dim">{territoryLine(territory)}</p>}
        <EventLines events={events} approaching={approachingEvents} cell={target.coordinates} now={now} />
        {site && (
          <>
            <p className="m-0 text-body font-semibold text-ink">{site.name}</p>
            {siteLines(site, now).map(line => <p key={line} className="m-0">{line}</p>)}
          </>
        )}
      </>
    )
  } else {
    content = (
      <>
        <p className="m-0 font-mono text-body tabular-nums text-ink">{coordinates}</p>
        <p className="m-0 text-ink">{terrainLabel(terrain?.terrain)}</p>
        <p className="m-0 text-amber-dim">{STATE_LINE[state]}</p>
        {territoryLine(territory) && <p className="m-0 text-amber-dim">{territoryLine(territory)}</p>}
        {terrain && terrainDescription(terrain) && <p className="m-0">{terrainDescription(terrain)}</p>}
        {explored
          ? (
            <p role="group" className="m-0 font-mono tabular-nums" aria-label="Coefficients : plastique, champignon, eau, solaire">
              <CoefficientIcon resource="plastic" /> {formatCoefficient(explored.plastic)} · <CoefficientIcon resource="mushroom" /> {formatCoefficient(explored.mushroom)} · <CoefficientIcon resource="water" /> {formatCoefficient(explored.water)} · ☼ {formatCoefficient(explored.solar)}
            </p>
          )
          : <p className="m-0">Coefficients inconnus</p>}
        {improvementLine(explored?.improvement) && <p className="m-0 text-terminal">{improvementLine(explored?.improvement)}</p>}
        {wreckage && <p className="m-0 text-amber-dim">{wreckageHoverLine(wreckage, now)}</p>}
        <EventLines events={events} approaching={approachingEvents} cell={target.coordinates} now={now} />
        {site && (
          <>
            <p className="m-0 text-body font-semibold text-ink">{site.name}</p>
            {siteLines(site, now).map(line => <p key={line} className="m-0">{line}</p>)}
          </>
        )}
      </>
    )
  }

  return (
    <div
      role="tooltip"
      className="map-hover-card pointer-events-none absolute z-10 surface-panel border-edge px-3 py-2 text-meta text-label"
      style={{ left, top, width: CARD_WIDTH }}
    >
      {content}
    </div>
  )
}
