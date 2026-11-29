import React from 'react'
import { Link } from '@tanstack/react-router'
import { Coordinates, MovementAction, WorldMarkerCity, WorldMarkerOutpost, WorldSite, WorldTargetIntel, WorldWreckageKnowledge } from '@eoneom/api-client'

import { allianceDisplayName } from '#alliance/translations'
import { FactionTranslations } from '#faction/translations'
import { RELATION_NAMES } from '#map/helper'
import { CellTerrain, terrainDescription, terrainLabel } from '#map/relief'
import { outpostLabel } from '#map/markers'
import {
  ExploredCell,
  TERRAIN_METRIC_LABELS,
  formatCoefficient,
  terrainBin,
  terrainBinLabel,
  terrainValue,
} from '#map/overlays'
import { TerrainMetric } from '#map/search'
import { MapCellAction } from '#map/cell-menu'
import { IntelSummary, NO_REPORT } from '#map/drawer/targets'
import { formatWreckageAmounts, wreckageSeenLine } from '#map/wreckage'
import { PlayerLink } from '#player/link'
import { EntityThumb } from '#ui/entity-thumb'
import { siteArtSrc } from '#expedition/art'
import { SITE_KIND_LABELS, siteLines } from '#expedition/translations'
import { improvementLine } from '#terraform/format'

interface Props {
  coordinates: Coordinates
  /** Terrain, altitude and features of the cell (slice 055). */
  terrain: CellTerrain | undefined
  explored: ExploredCell | undefined
  /** Active « Bonus de terrain » metric, to show the cell's bin. */
  metric: TerrainMetric | null
  city: WorldMarkerCity | null
  outpost: WorldMarkerOutpost | null
  /** Spy summary of an enemy or system settlement: `undefined` while loading or not applicable. */
  intel: WorldTargetIntel | null | undefined
  attack: number
  /** Wreckage the viewer knows of here (slice 048); without it, no line at all (never « aucune épave »). */
  wreckage?: WorldWreckageKnowledge
  /** The site visible to the viewer here (slice 049). */
  site?: WorldSite
  now: number
  actions: MapCellAction[]
  notice?: string
  onAction: (action: MapCellAction) => void
}

const SettlementBlock: React.FC<{ city: WorldMarkerCity | null; outpost: WorldMarkerOutpost | null }> = ({ city, outpost }) => {
  const marker = city ?? outpost
  if (!marker) return null
  const name = city ? city.name : outpostLabel((outpost as WorldMarkerOutpost).type)
  return (
    <div className="details-block space-y-1">
      <p className="m-0 text-title text-ink">{allianceDisplayName(name, marker.alliance_tag)}</p>
      <p className="m-0 text-meta text-label">
        <PlayerLink id={marker.player_id} name={marker.owner_name} alliance_tag={marker.alliance_tag} /> · {FactionTranslations[marker.faction_code].name}
      </p>
      <p className="m-0 text-meta text-label">Relation : <span className="text-ink">{RELATION_NAMES[marker.relation]}</span></p>
      {city && outpost && <p className="m-0 text-meta text-label">Avec {outpostLabel(outpost.type).toLowerCase()} sur la case.</p>}
    </div>
  )
}

/** Selected cell in the drawer (slice 044): terrain, coefficients, settlement, intel and the allowed actions. */
export const MapDrawerCell: React.FC<Props> = ({
  coordinates,
  terrain,
  explored,
  metric,
  city,
  outpost,
  intel,
  attack,
  wreckage,
  site,
  now,
  actions,
  notice,
  onAction,
}) => {
  const relation = (city ?? outpost)?.relation
  const hostile = relation === 'enemy' || relation === 'system'
  // « Récupérer » sits in the « Épaves » line; the other actions stay at the bottom.
  const collect = actions.find(action => action.action === MovementAction.COLLECT)
  // « Explorer le site » sits in the site block (slice 049).
  const exploreSite = site ? actions.find(action => action.key === 'explore_site') : undefined
  const otherActions = actions.filter(action => action !== collect && action !== exploreSite)

  return (
    <div className="space-y-3">
      <p className="m-0 text-meta text-label">
        Case <span className="font-mono tabular-nums text-ink">({coordinates.x}, {coordinates.y})</span> · {terrainLabel(terrain?.terrain)}
      </p>
      {terrain && <p className="m-0 text-meta text-label">{terrainDescription(terrain)}</p>}

      <SettlementBlock city={city} outpost={outpost} />

      {site && (
        <div className="details-block space-y-2">
          <div className="flex gap-3">
            <EntityThumb src={siteArtSrc(site.type)} alt="" size="lg" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="m-0 text-caption uppercase tracking-wider text-label">{SITE_KIND_LABELS[site.kind]}</p>
              <p className="m-0 text-title text-ink">{site.name}</p>
              {site.description && <p className="m-0 text-meta text-amber-dim">{site.description}</p>}
              {siteLines(site, now).map(line => <p key={line} className="m-0 text-meta text-label">{line}</p>)}
            </div>
          </div>
          {site.pending_site_event_id && (
            <p className="m-0 text-body text-amber">
              Vos troupes attendent :{' '}
              <Link to="/expedition/$siteEventId" params={{ siteEventId: site.pending_site_event_id }} className="text-amber underline">Décider</Link>
            </p>
          )}
          {exploreSite && (
            <div>
              <button
                type="button"
                className="mt-1 w-full cursor-pointer rounded-sm border border-copper bg-copper/30 px-3 py-2 text-left text-meta font-semibold uppercase tracking-wide text-amber hover:bg-copper/50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={Boolean(exploreSite.disabledReason)}
                onClick={() => onAction(exploreSite)}
              >
                {exploreSite.label}
              </button>
              {exploreSite.disabledReason && <p className="m-0 mt-1 text-caption text-label">{exploreSite.disabledReason}</p>}
            </div>
          )}
        </div>
      )}

      {explored ? (
        <div className="details-block">
          <h3 className="m-0 field-label">Coefficients de la cellule</h3>
          <ul className="m-0 list-none space-y-1 p-0 text-body text-ink">
            <li>Plastique : <span className="font-mono tabular-nums">{formatCoefficient(explored.plastic)}</span></li>
            <li>Champignon : <span className="font-mono tabular-nums">{formatCoefficient(explored.mushroom)}</span></li>
            <li>Eau : <span className="font-mono tabular-nums">{formatCoefficient(explored.water)}</span></li>
            <li>Solaire : <span className="font-mono tabular-nums">{formatCoefficient(explored.solar)}</span></li>
          </ul>
          {improvementLine(explored.improvement) && <p className="m-0 mt-1 text-meta text-terminal">{improvementLine(explored.improvement)}</p>}
          {metric && (
            <p className="m-0 mt-1 text-meta text-label">
              {TERRAIN_METRIC_LABELS[metric]} : classe {terrainBinLabel(terrainBin(terrainValue(explored, metric)))}
            </p>
          )}
        </div>
      ) : (
        <p className="m-0 text-meta text-label">Case inexplorée : coefficients inconnus.</p>
      )}

      {wreckage && (
        <div className="details-block space-y-1">
          <h3 className="m-0 field-label">Épaves</h3>
          <p className="m-0 font-mono text-body tabular-nums text-ink">{formatWreckageAmounts(wreckage.wreckage)}</p>
          <p className="m-0 text-meta text-label">{wreckageSeenLine(wreckage, now)}</p>
          {collect && (
            <div>
              <button
                type="button"
                className="mt-1 w-full cursor-pointer rounded-sm border border-copper bg-copper/30 px-3 py-2 text-left text-meta font-semibold uppercase tracking-wide text-amber hover:bg-copper/50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={Boolean(collect.disabledReason)}
                onClick={() => onAction(collect)}
              >
                {collect.label}
              </button>
              {collect.disabledReason && <p className="m-0 mt-1 text-caption text-label">{collect.disabledReason}</p>}
            </div>
          )}
        </div>
      )}

      {hostile && (
        <div className="details-block">
          <h3 className="m-0 field-label">Renseignement</h3>
          {intel === undefined && <p className="m-0 text-meta text-label">Chargement…</p>}
          {intel === null && <p className="m-0 text-meta text-label">{NO_REPORT}</p>}
          {intel && (
            <>
              <IntelSummary intel={intel} attack={attack} now={now} />
              <Link to="/inbox/report" search={{ report_id: intel.report_id }} className="text-meta">Voir le rapport</Link>
            </>
          )}
        </div>
      )}

      {(otherActions.length > 0 || notice) && (
        <div className="space-y-2 border-t border-rust/40 pt-3">
          {otherActions.map(action => (
            <div key={action.key}>
              <button
                type="button"
                className="w-full cursor-pointer rounded-sm border border-copper bg-copper/30 px-3 py-2 text-left text-meta font-semibold uppercase tracking-wide text-amber hover:bg-copper/50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={Boolean(action.disabledReason)}
                onClick={() => onAction(action)}
              >
                {action.label}
              </button>
              {(action.disabledReason ?? action.hint) && <p className="m-0 mt-1 text-caption text-label">{action.disabledReason ?? action.hint}</p>}
            </div>
          ))}
          {notice && <p className="m-0 text-meta text-label">{notice}</p>}
        </div>
      )}
    </div>
  )
}
