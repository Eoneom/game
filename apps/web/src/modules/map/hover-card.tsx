import React from 'react'
import { Coordinates, WorldEventView, WorldSite, WorldTargetIntel, WorldWreckageKnowledge } from '@eoneom/api-client'

import { allianceDisplayName } from '#alliance/translations'
import { FactionTranslations } from '#faction/translations'
import { MovementActionLabels } from '#movement/translations'
import { RELATION_NAMES } from '#map/helper'
import { CellTerrain, terrainDescription, terrainLabel } from '#map/relief'
import { ScreenMarker, outpostLabel } from '#map/markers'
import { MapArrow, formatCountdown } from '#map/movements'
import { ExploredCell, formatCoefficient, formatReportAge } from '#map/overlays'
import { wreckageHoverLine } from '#map/wreckage'
import { siteLines } from '#expedition/translations'
import { worldEventHoverLine } from '#world-event/map'
import { improvementLine } from '#terraform/format'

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
  now: number
}

const CARD_WIDTH = 256

/** HTML tooltip of the map (slice 044): settlement, movement or empty cell. */
export const MapHoverCard: React.FC<Props> = ({ target, anchor, stage, terrain, explored, intel, wreckage, site, events = [], now }) => {
  const left = anchor.x + 8 + CARD_WIDTH > stage.width ? Math.max(0, anchor.x - CARD_WIDTH - 8) : anchor.x + 8
  const top = Math.max(0, Math.min(anchor.y, stage.height - 140))
  const coordinates = `(${target.coordinates.x}, ${target.coordinates.y})`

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
        {intel !== undefined && (
          <p className="m-0">{intel ? `Rapport d'espionnage : il y a ${formatReportAge(intel.recorded_at, now)}` : 'Aucun rapport d\'espionnage'}</p>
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
          ({arrow.origin.x}, {arrow.origin.y}) → ({arrow.destination.x}, {arrow.destination.y})
        </p>
        <p className="m-0 font-mono tabular-nums">
          {arrow.inBattle ? 'En bataille' : arrow.onSite ? 'Sur site : en attente d\'ordres' : `Arrivée dans ${formatCountdown((arrow.arrive_at - now) / 1000)}`}
        </p>
      </>
    )
  } else {
    content = (
      <>
        <p className="m-0 font-mono text-body tabular-nums text-ink">{coordinates}</p>
        <p className="m-0 text-ink">{terrainLabel(terrain?.terrain)}</p>
        {terrain && terrainDescription(terrain) && <p className="m-0">{terrainDescription(terrain)}</p>}
        {explored
          ? (
            <p role="group" className="m-0 font-mono tabular-nums" aria-label="Coefficients : plastique, champignon, eau, solaire">
              ▣ {formatCoefficient(explored.plastic)} · ◍ {formatCoefficient(explored.mushroom)} · ≋ {formatCoefficient(explored.water)} · ☼ {formatCoefficient(explored.solar)}
            </p>
          )
          : <p className="m-0">Inexplorée</p>}
        {improvementLine(explored?.improvement) && <p className="m-0 text-terminal">{improvementLine(explored?.improvement)}</p>}
        {wreckage && <p className="m-0 text-amber-dim">{wreckageHoverLine(wreckage, now)}</p>}
        {events.map(event => <p key={event.id} className="m-0 text-amber">{worldEventHoverLine(event, now)}</p>)}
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
