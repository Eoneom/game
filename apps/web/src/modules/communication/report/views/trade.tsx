import React from 'react'
import { ExchangeSide, exchange_lot_size } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'
import { GameTime } from '#ui/game-time'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'
import { ExchangeResourceLabels } from '#exchange/translations'
import { ExchangePrice } from '#exchange/amounts'
import { formatInteger } from '#helpers/number'
import { caravanReportLines } from '#communication/report/world-event-details'
import { plural, ReportBuilder, ReportFact, ReportTroopList } from '#communication/report/layout'

/** `trade` (« Bourse »): one faction exchange fill, from the reader's side (035). */
export const tradeView: ReportBuilder = report => {
  const trade = report.trade
  if (!trade) return null
  const resource = ExchangeResourceLabels[trade.resource].toLowerCase()
  const lots = plural(trade.lots, 'lot', 'lots')
  const sent = trade.side === ExchangeSide.SELL
    ? { plastic: 0, mushroom: 0, plasma: 0, water: 0, [trade.resource]: trade.lots * exchange_lot_size[trade.resource] }
    : { plastic: 0, mushroom: 0, plasma: 0, water: trade.lots * trade.price }
  const facts: ReportFact[] = [
    { label: 'Prix', value: <ExchangePrice price={trade.price} /> },
    { label: 'Partenaire', value: <>{trade.counterparty_name} · {trade.counterparty_city.name} <CoordinatesLink coordinates={trade.counterparty_city.coordinates} /></> },
    { label: 'Vous envoyez', value: <><ResourceList amounts={sent} />, arrivée <GameTime at={trade.outgoing_arrive_at} /></> },
    { label: 'Vous recevez', value: <><ResourceList amounts={report.resources} />, arrivée <GameTime at={trade.incoming_arrive_at} /></> },
  ]
  if (trade.refunded_water > 0) facts.push({ label: 'Rendu', value: <ResourceAmount resource="water" amount={trade.refunded_water} /> })
  return {
    headline: trade.side === ExchangeSide.SELL
      ? `Bourse : vente de ${lots} de ${resource} conclue`
      : `Bourse : achat de ${lots} de ${resource} conclu`,
    tone: 'success',
    facts,
    details: (
      <>
        <p>Votre ville : {trade.city.name} <CoordinatesLink coordinates={trade.city.coordinates} /></p>
        {trade.refunded_water > 0 && <p>La différence avec votre prix limite est rendue à votre stock.</p>}
        <p>Les convois de la bourse ne peuvent pas être interceptés.</p>
        {report.troops.length > 0 && (
          <>
            <h2 className="details-section">Transporteurs envoyés</h2>
            <ReportTroopList lines={report.troops} own label="Transporteurs envoyés" />
          </>
        )}
      </>
    ),
  }
}

/** `caravan` (« Caravane marchande »): a sale to a merchant caravan (053). */
export const caravanView: ReportBuilder = report => {
  const caravan = report.caravan
  if (!caravan) return null
  const resource = ExchangeResourceLabels[caravan.resource].toLowerCase()
  const sold = caravan.lots_sold > 0
  const facts: ReportFact[] = sold
    ? [
      { label: 'Prix', value: <><ResourceAmount resource="water" amount={caravan.price} /> par lot</> },
      { label: 'Gain', value: <ResourceAmount resource="water" amount={caravan.water} /> },
    ]
    : []
  if (caravan.unsold_lots > 0) facts.push({ label: 'Invendus', value: `${formatInteger(caravan.unsold_lots)} lots repartent` })
  return {
    headline: sold
      ? `Caravane : ${plural(caravan.lots_sold, 'lot', 'lots')} de ${resource} vendu${caravan.lots_sold > 1 ? 's' : ''}`
      : 'Caravane : rien vendu',
    tone: sold ? 'success' : 'neutral',
    facts,
    details: (
      <>
        <p>Caravane en <CoordinatesLink coordinates={report.destination} /></p>
        {caravanReportLines(caravan).map((line, index) => <p key={index}>{line}</p>)}
      </>
    ),
  }
}
