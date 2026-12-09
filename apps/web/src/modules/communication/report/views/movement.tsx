import React from 'react'

import { Report } from '#types'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'
import { PlayerLink } from '#player/link'
import { allianceDisplayName } from '#alliance/translations'
import { rebaseReasonLine } from '#territory/format'
import { movementSendPath } from '#movement/navigation'
import { isWreckageEmpty } from '#map/wreckage'
import { formatInteger } from '#helpers/number'
import { ReportMapSection } from '#communication/report/map-details'
import { collectCapacity, explorationWreckageLine } from '#communication/report/wreckage'
import {
  hasResources,
  placePhrase,
  plural,
  ReportBuilder,
  ReportFact,
  ReportPlace,
  ReportTroopList,
  resolvePlace,
  sumCounts,
} from '#communication/report/layout'

const units = (report: Report): string => plural(sumCounts(report.troops), 'unité', 'unités')

const TroopsDetails: React.FC<{ report: Report, title: string }> = ({ report, title }) => report.troops.length > 0
  ? (
    <>
      <h2 className="details-section">{title}</h2>
      <ReportTroopList lines={report.troops} own label={title} />
    </>
  )
  : null

const facts = (list: (ReportFact | null | undefined | false)[]): ReportFact[] => list.filter((fact): fact is ReportFact => Boolean(fact))

/** `exploration` (« Exploration »): what the scouts mapped (064) and the wreckage seen (048). */
export const explorationView: ReportBuilder = report => {
  const map = report.map
  const cell = <CoordinatesLink coordinates={report.destination} />
  const wreckage = explorationWreckageLine(report.resources)
  const headline = !map
    ? <>Exploration de {cell} terminée</>
    : map.cells_revealed > 0
      ? <>Exploration de {cell} : {plural(map.cells_revealed, 'case cartographiée', 'cases cartographiées')}</>
      : <>Exploration de {cell} : rien de neuf</>
  return {
    headline,
    tone: 'neutral',
    facts: facts([
      map && map.sites_found.length > 0 && { label: 'Sites repérés', value: formatInteger(map.sites_found.length) },
      map && map.contacts.length > 0 && { label: 'Premiers contacts', value: formatInteger(map.contacts.length) },
      wreckage !== null && { label: 'Épaves découvertes', value: <ResourceList amounts={report.resources} /> },
      map && {
        label: 'Éclaireurs',
        value: map.outcome === 'reconnaissance' ? 'restent sur place en reconnaissance' : 'reprennent la route du retour',
      },
    ]),
    details: (
      <>
        {map && <ReportMapSection map={map} />}
        <TroopsDetails report={report} title="Troupes" />
      </>
    ),
  }
}

/** `base` (« Arrivée de troupes »): own troops arrived at a place of the player. */
export const baseView: ReportBuilder = (report, context) => ({
  headline: <>Troupes arrivées {placePhrase(resolvePlace(report.destination, context.directory))}</>,
  tone: 'neutral',
  facts: facts([
    { label: 'Troupes', value: units(report) },
    hasResources(report.resources) && { label: 'Ressources apportées', value: <ResourceList amounts={report.resources} /> },
    { label: 'Départ', value: <ReportPlace place={resolvePlace(report.origin, context.directory)} /> },
  ]),
  details: <TroopsDetails report={report} title="Troupes" />,
})

/** `rebase` (« Installation impossible »): the troops could not settle and go back (065). */
export const rebaseView: ReportBuilder = (report, context) => {
  const cell = <CoordinatesLink coordinates={report.destination} />
  const claimant = report.rebase?.claimant
  const reason = report.rebase?.reason === 'territory_claimed'
    ? `la case appartient au territoire ${claimant ? `de ${allianceDisplayName(claimant.name, claimant.alliance_tag)}` : 'd\'un autre joueur'}`
    : 'limite d\'avant-postes atteinte'
  return {
    headline: <>Installation impossible en {cell} : {reason}</>,
    tone: 'failure',
    facts: [
      { label: 'Troupes', value: <>{units(report)} en route vers <ReportPlace place={resolvePlace(report.origin, context.directory)} /></> },
    ],
    details: (
      <>
        <p>{rebaseReasonLine(report.rebase)}</p>
        <TroopsDetails report={report} title="Troupes" />
      </>
    ),
  }
}

/** `transport` (« Transport »): resources unloaded, the surplus sent back. */
export const transportView: ReportBuilder = (report, context) => {
  const where = placePhrase(resolvePlace(report.destination, context.directory))
  const sent_back = hasResources(report.remaining_resources)
  return {
    headline: sent_back
      ? <>Livraison {where} : entrepôts pleins, une partie repart</>
      : <>Livraison {where} : ressources déposées</>,
    tone: sent_back ? 'neutral' : 'success',
    facts: facts([
      { label: 'Déposé', value: <ResourceList amounts={report.resources} empty="rien" /> },
      sent_back && { label: 'Renvoyé', value: <ResourceList amounts={report.remaining_resources} /> },
      { label: 'Transporteurs', value: units(report) },
    ]),
    details: <TroopsDetails report={report} title="Transporteurs" />,
  }
}

/** `collect` (« Récupération »): wreckage picked up and what is left on the cell (048). */
export const collectView: ReportBuilder = (report, context) => {
  const cell = <CoordinatesLink coordinates={report.destination} />
  const collected = !isWreckageEmpty(report.resources)
  const left = !isWreckageEmpty(report.remaining_resources)
  const capacity = formatInteger(collectCapacity(report.troops))
  return {
    headline: collected ? <>Récupération en {cell} : épaves rapportées</> : <>Récupération en {cell} : rien à récupérer</>,
    tone: collected ? 'success' : 'neutral',
    facts: [
      { label: 'Récupéré', value: collected ? <ResourceList amounts={report.resources} /> : 'rien : d\'autres sont passés avant vous' },
      { label: 'Reste sur place', value: left ? <ResourceList amounts={report.remaining_resources} /> : 'la case est vide' },
      // Collectors take what they can carry: anything left means they filled up.
      { label: 'Capacité', value: collected && left ? `pleine (${capacity})` : capacity },
    ],
    actions: left && context.origin
      ? [ { label: 'Récupérer le reste', to: movementSendPath(context.origin), search: { action: 'collect', x: report.destination.x, y: report.destination.y } } ]
      : [],
    details: <TroopsDetails report={report} title="Collecteurs envoyés" />,
  }
}

/** `reinforcement` (« Renforts alliés »): an ally stationed troops in the player's city (033). */
export const reinforcementView: ReportBuilder = (report, context) => {
  const where = placePhrase(resolvePlace(report.destination, context.directory))
  const owner = report.reinforcement
  return {
    headline: owner
      ? <><PlayerLink id={owner.owner_player_id} name={owner.owner_name} /> a stationné {units(report)} {where}</>
      : <>Des renforts alliés ont stationné {units(report)} {where}</>,
    tone: 'neutral',
    facts: [
      { label: 'Troupes', value: units(report) },
      { label: 'Rappel', value: 'seul leur propriétaire peut les rappeler' },
    ],
    details: (
      <>
        <p>Elles défendent avec votre garnison.</p>
        {report.troops.length > 0 && (
          <>
            <h2 className="details-section">Troupes stationnées</h2>
            <ReportTroopList lines={report.troops} own={false} label="Troupes stationnées" />
          </>
        )}
      </>
    ),
  }
}

/** `delivery` (« Livraison alliée »): an ally's resource route unloaded in the city (061). */
export const deliveryView: ReportBuilder = (report, context) => {
  const where = placePhrase(resolvePlace(report.destination, context.directory))
  const delivery = report.delivery
  return {
    headline: delivery
      ? <>Livraison de <PlayerLink id={delivery.sender_player_id} name={delivery.sender_name} /> reçue {where}</>
      : <>Livraison d&apos;un allié reçue {where}</>,
    tone: 'success',
    facts: facts([
      { label: 'Reçu', value: <ResourceList amounts={report.resources} empty="rien" /> },
      delivery && { label: 'Route', value: `« ${delivery.route_name} »` },
    ]),
    details: <p>Le surplus repart avec les transporteurs.</p>,
  }
}
