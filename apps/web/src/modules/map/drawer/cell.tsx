import React from 'react'
import { type TerritoryOwnerLike, territoryLine } from '#territory/format'
import { Link } from '@tanstack/react-router'
import { CellState, Coordinates, MovementAction, WorldMarkerCity, WorldMarkerOutpost, WorldSite, WorldTargetIntel, WorldWreckageKnowledge } from '@eoneom/api-client'

import { formatCoordinates } from '#helpers/coordinates'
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
import { FOG_COPY } from '#map/fog'
import { IntelSummary, NO_REPORT } from '#map/drawer/targets'
import { wreckageSeenLine } from '#map/wreckage'
import { PlayerLink } from '#player/link'
import { CopyCoordinatesButton } from '#ui/copy-coordinates'
import { EntityHero } from '#ui/entity-hero'
import { ResourceLabel } from '#ui/resource/resource-label'
import { ResourceList } from '#ui/resource/resource-list'
import { siteArtSrc } from '#expedition/art'
import { SITE_KIND_LABELS, siteLines } from '#expedition/translations'
import { improvementLine } from '#terraform/format'
import { immunityText } from '#occupation/format'

/** The cell's state for the viewer's side (slice 064). */
const CELL_STATE_LINE: Record<CellState, string> = {
  unknown: `${FOG_COPY.state.unknown} : ${FOG_COPY.unknownHint}`,
  mapped: `${FOG_COPY.state.mapped} : ${FOG_COPY.mappedHint}`,
  in_view: `${FOG_COPY.state.in_view} : ${FOG_COPY.inViewHint}`,
}

interface Props {
  coordinates: Coordinates
  /** Terrain, altitude and features of the cell (slice 055). */
  terrain: CellTerrain | undefined
  explored: ExploredCell | undefined
  /** Inconnu, Cartographié or En vue (slice 064); absent = known and in view. */
  state?: CellState
  /** The settlement shown is remembered (slice 064): « Vu il y a 3 j : la situation a pu changer ». */
  stale?: string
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
  /** Who claims the cell, as the viewer may see it (slice 065); `null` when free. */
  territory?: TerritoryOwnerLike | null
  now: number
  actions: MapCellAction[]
  notice?: string
  onAction: (action: MapCellAction) => void
}

const SettlementBlock: React.FC<{ city: WorldMarkerCity | null; outpost: WorldMarkerOutpost | null; now: number }> = ({ city, outpost, now }) => {
  const marker = city ?? outpost
  const occupation = city?.occupation ?? outpost?.occupation
  const immuneUntil = city?.occupation_immune_until ?? outpost?.occupation_immune_until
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
      {occupation && (
        <p className="m-0 text-meta text-danger">
          Occupée par <PlayerLink id={occupation.occupier_id} name={occupation.occupier_name} /> · {RELATION_NAMES[occupation.relation]}
        </p>
      )}
      {!occupation && immuneUntil && immuneUntil > now && <p className="m-0 text-meta text-terminal">{immunityText(immuneUntil)}</p>}
    </div>
  )
}

/** Selected cell in the drawer (slice 044): terrain, coefficients, settlement, intel and the allowed actions. */
export const MapDrawerCell: React.FC<Props> = ({
  coordinates,
  terrain,
  explored,
  state = 'in_view',
  stale,
  metric,
  city,
  outpost,
  intel,
  attack,
  wreckage,
  site,
  territory = null,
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
        Case <span className="font-mono tabular-nums text-ink">{formatCoordinates(coordinates)}</span>{' '}
        <CopyCoordinatesButton coordinates={coordinates} /> · {terrainLabel(terrain?.terrain)}
      </p>
      {terrain && <p className="m-0 text-meta text-label">{terrainDescription(terrain)}</p>}
      <p className="m-0 text-meta text-amber-dim">{CELL_STATE_LINE[state]}</p>
      {territoryLine(territory) && <p className="m-0 text-meta text-label">{territoryLine(territory)}</p>}

      <SettlementBlock city={city} outpost={outpost} now={now} />
      {stale && <p className="m-0 text-meta text-amber-dim">{stale}</p>}

      {site && (
        <div className="details-block space-y-2">
          <EntityHero src={siteArtSrc(site.type)} alt="" />
          <div className="flex gap-3">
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
            <li><ResourceLabel resource="plastic">: <span className="font-mono tabular-nums">{formatCoefficient(explored.plastic)}</span></ResourceLabel></li>
            <li><ResourceLabel resource="mushroom">: <span className="font-mono tabular-nums">{formatCoefficient(explored.mushroom)}</span></ResourceLabel></li>
            <li><ResourceLabel resource="water">: <span className="font-mono tabular-nums">{formatCoefficient(explored.water)}</span></ResourceLabel></li>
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
        <p className="m-0 text-meta text-label">{state === 'unknown' ? 'Personne n\'a vu ces terres : coefficients inconnus.' : 'Coefficients inconnus.'}</p>
      )}

      {wreckage && (
        <div className="details-block space-y-1">
          <h3 className="m-0 field-label">Épaves</h3>
          <p className="m-0 font-mono text-body tabular-nums text-ink"><ResourceList amounts={wreckage.wreckage} zeros /></p>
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
