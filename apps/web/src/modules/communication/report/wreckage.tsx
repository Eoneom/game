import React from 'react'
import {
  Coordinates,
  ReportBattleWreckage,
  TroopCode,
  TroopRole,
  faction_logistics_modifier,
  troop_faction,
  troop_role,
} from '@eoneom/api-client'
import { troop_characteristics } from '@server-core/troop/constant/characteristic'
import { Link } from '@tanstack/react-router'

import { Report } from '#types'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { useOptionalLocation } from '#location/context'
import { LocationLabel, useLocationDirectory } from '#movement/location-label'
import { MovementOrigin, movementListPath, movementSendPath } from '#movement/navigation'
import { ReportTypeLabels } from '#communication/report/translations'
import { artImageProps } from '#ui/art-image'
import { Wreckage, isWreckageEmpty } from '#map/wreckage'
import { formatInteger } from '#helpers/number'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'

const AnyLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, unknown>
  className?: string
  children: React.ReactNode
}>

type ResourceLike = { plastic: number; mushroom: number; plasma: number }

const asWreckage = (resources: ResourceLike): Wreckage => ({
  plastic: resources.plastic,
  mushroom: resources.mushroom,
  plasma: resources.plasma,
})

/** The location the player acts from, for the « Récupérer » and movement links (slice 048). */
const useActingOrigin = (): MovementOrigin | null => {
  const location = useOptionalLocation()
  if (location?.cityId) return { kind: 'city', id: location.cityId }
  if (location?.outpostId) return { kind: 'outpost', id: location.outpostId }
  return null
}

/** Non-zero wreckage amounts with their icons (slice 067, were glyphs before). */
const Amounts: React.FC<{ wreckage: Wreckage }> = ({ wreckage }) => <ResourceList amounts={wreckage} />

/** Battle report wreckage lines (slice 048), per perspective; nodes since 067. */
export const battleWreckageLines = (wreckage: ReportBattleWreckage, cell: Coordinates) => ({
  created: <>Épaves laissées par la bataille : {isWreckageEmpty(wreckage.created) ? 'aucune' : <Amounts wreckage={wreckage.created} />}</>,
  hauled: isWreckageEmpty(wreckage.hauled) ? null : <>Vos transporteurs ont récupéré <Amounts wreckage={wreckage.hauled} /></>,
  overflow: isWreckageEmpty(wreckage.returned_overflow)
    ? null
    : <>Entrepôts pleins : <Amounts wreckage={wreckage.returned_overflow} /> laissés sur place</>,
  left: isWreckageEmpty(wreckage.left)
    ? 'Plus aucune épave sur la case.'
    : <>Restent sur la case <CoordinatesLink coordinates={cell} /> : <Amounts wreckage={wreckage.left} /></>,
  can_collect: !isWreckageEmpty(wreckage.left),
})

/** The send wizard prefilled with « Récupérer » on the cell. */
const CollectLink: React.FC<{ cell: Coordinates; className?: string }> = ({ cell, className }) => {
  const origin = useActingOrigin()
  if (!origin) return null
  return (
    <AnyLink to={movementSendPath(origin)} search={{ action: 'collect', x: cell.x, y: cell.y }} className={className}>
      Récupérer
    </AnyLink>
  )
}

export const BattleWreckageSection: React.FC<{ wreckage: ReportBattleWreckage; report: Report }> = ({ wreckage, report }) => {
  const directory = useLocationDirectory()
  const origin = useActingOrigin()
  const lines = battleWreckageLines(wreckage, report.destination)
  return (
    <section aria-label="Épaves" className="space-y-1">
      <h2 className="details-section">Épaves</h2>
      <p className="details-meta">{lines.created}</p>
      {lines.hauled && (
        <>
          <p className="details-meta">{lines.hauled}</p>
          {wreckage.hauled_to === 'location' && (
            <p className="details-meta">Livré à <LocationLabel coordinates={report.destination} directory={directory} /></p>
          )}
          {wreckage.hauled_to === 'return_trip' && (
            <p className="details-meta">
              {wreckage.return_movement_id && origin ? (
                <>
                  <AnyLink to={`${movementListPath(origin)}/${wreckage.return_movement_id}`}>En route</AnyLink>
                  {' '}vers <LocationLabel coordinates={report.origin} directory={directory} />
                </>
              ) : <>En route vers <LocationLabel coordinates={report.origin} directory={directory} /></>}
            </p>
          )}
          {lines.overflow && <p className="details-meta">{lines.overflow}</p>}
        </>
      )}
      <p className="details-meta">
        {lines.left}
        {lines.can_collect && <> <CollectLink cell={report.destination} /></>}
      </p>
    </section>
  )
}

/**
 * Units the collectors carry: carriers (with their faction's logistics bonus, slice 039) and salvagers, as the
 * server counts it.
 */
export const collectCapacity = (troops: { code: TroopCode; count: number }[]): number => troops.reduce((total, troop) => {
  const base = troop_characteristics[troop.code].transport_capacity
  // Guild units (slice 056) have no faction of their own: no faction bonus counted here.
  const faction = troop_faction[troop.code]
  const multiplier = troop_role[troop.code] === TroopRole.CARRIER && faction
    ? faction_logistics_modifier[faction]?.transport_capacity ?? 1
    : 1
  return total + (multiplier === 1 ? base : Math.round(base * multiplier)) * troop.count
}, 0)

/** `collect` report lines (slice 048). */
export const collectReportLines = (report: Pick<Report, 'resources' | 'remaining_resources' | 'troops'>) => {
  const collected = asWreckage(report.resources)
  const left = asWreckage(report.remaining_resources)
  const capacity = collectCapacity(report.troops)
  return {
    collected: isWreckageEmpty(collected)
      ? 'Il n\'y avait plus rien à récupérer : d\'autres sont passés avant vous.'
      : <>Récupéré : <Amounts wreckage={collected} /></>,
    left: isWreckageEmpty(left) ? 'La case est vide.' : <>Reste sur place : <Amounts wreckage={left} /></>,
    // Collectors take what they can carry: anything left means they filled up.
    capacity: !isWreckageEmpty(left) && !isWreckageEmpty(collected)
      ? `Capacité pleine (${formatInteger(capacity)})`
      : `Capacité : ${formatInteger(capacity)}`,
  }
}

export const CollectReportDetails: React.FC<{ report: Report }> = ({ report }) => {
  const lines = collectReportLines(report)
  return (
    <LayoutDetailsContent>
      <h1>{ReportTypeLabels[report.type]}</h1>
      <p className="details-meta">Récupération en <CoordinatesLink coordinates={report.destination} /></p>
      <p className="details-meta">{lines.collected}</p>
      <p className="details-meta">{lines.left}</p>
      <p className="details-meta">{lines.capacity}</p>
      <h2 className="details-section">Collecteurs envoyés</h2>
      <ul>
        {report.troops.map(troop => (
          <li key={troop.code} className="flex items-center gap-2">
            <img {...artImageProps(troopImageSrc(troop.code), 32)} alt={TroopTranslations[troop.code].name} className="h-8 w-8" />
            {TroopTranslations[troop.code].name} × {troop.count}
          </li>
        ))}
      </ul>
    </LayoutDetailsContent>
  )
}

/** Spy report line: present on successful reports written since slice 048. */
export const spyWreckageLine = (wreckage: Wreckage | undefined): React.ReactNode => {
  if (!wreckage) return null
  return isWreckageEmpty(wreckage) ? 'Aucune épave sur la case' : <>Épaves sur la case : <Amounts wreckage={wreckage} /></>
}

/** Exploration report line: the report's resources hold the wreckage seen (slice 048). */
export const explorationWreckageLine = (resources: ResourceLike): React.ReactNode =>
  isWreckageEmpty(asWreckage(resources)) ? null : <>Épaves découvertes : <Amounts wreckage={asWreckage(resources)} /></>
