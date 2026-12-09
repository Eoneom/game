import React from 'react'
import { BuildingCode, ExchangeResource, ExchangeSide, TechnologyCode, type ReportUpkeepMetadata, type UpkeepReportKind } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'
import { EntityLink } from '#ui/entity-link'
import { GameTime } from '#ui/game-time'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { formatDuration } from '#helpers/duration'
import { formatInteger } from '#helpers/number'
import type { ReportContext } from '#communication/report/context'
import { plural, ReportTroopList, type ReportAction, type ReportBuilder, type ReportFact } from '#communication/report/layout'

/** The four `upkeep` report titles (slice 077 §7). */
export const UPKEEP_REPORT_TITLES: Record<UpkeepReportKind, string> = {
  low_reserves: 'Réserves de vivres basses',
  shortage: 'Pénurie de vivres',
  desertion: 'Désertions',
  restored: 'Ravitaillement rétabli',
}

type UpkeepLoss = ReportUpkeepMetadata['losses'][number]

const percent = (value: number): string => `${Math.round(value * 100)} %`

const perHour = (amount: number, sign: '+' | '−'): React.ReactNode => (
  <><ResourceAmount resource="mushroom" amount={Math.round(amount)} sign={sign} />/h</>
)

const wholeHours = (hours: number): string => formatInteger(Math.max(0, Math.floor(hours)))

/** The troop page (« Entretien de l'armée » card, « Démobiliser ») of the acting place, else of the first own city. */
const troopPagePath = (context: ReportContext): string | null => {
  if (context.origin?.id) {
    return context.origin.kind === 'city' ? `/city/${context.origin.id}/base/troop` : `/outpost/${context.origin.id}/troop`
  }
  const city = context.directory.cities[0]
  return city ? `/city/${city.id}/base/troop` : null
}

/** Next steps (075 §3.6): the upkeep card, and the exchange while the army is hungry. */
const upkeepActions = (context: ReportContext, hungry: boolean): ReportAction[] => {
  const troops = troopPagePath(context)
  const actions: ReportAction[] = []
  if (troops) actions.push({ label: hungry ? 'Démobiliser des unités' : 'Voir l\'entretien de l\'armée', to: troops })
  if (hungry) actions.push({ label: 'Acheter des champignons', to: '/exchange', search: { resource: ExchangeResource.MUSHROOM, side: ExchangeSide.BUY } })
  return actions
}

/** Upkeep, production, deficit and reserves: the figures every hungry report starts with. */
const figureFacts = (upkeep: ReportUpkeepMetadata): ReportFact[] => [
  { label: 'Entretien', value: perHour(upkeep.rate_per_hour, '−') },
  { label: 'Production', value: perHour(upkeep.mushroom_production_per_hour, '+') },
  ...(upkeep.deficit_per_hour > 0 ? [ { label: 'Déficit', value: perHour(upkeep.deficit_per_hour, '−') } ] : []),
  ...(upkeep.reserves_hours !== null ? [ { label: 'Réserves', value: `encore ${wholeHours(upkeep.reserves_hours)} h` } ] : []),
]

/** What the player can do about it (§7 levers). */
const Levers: React.FC = () => (
  <>
    <h2 className="details-section">Que faire</h2>
    <ul aria-label="Que faire" className="m-0 list-disc space-y-0.5 pl-5 text-meta text-amber-dim">
      <li>« Démobiliser » des unités depuis la page des troupes</li>
      <li>Construire un <EntityLink kind="building" code={BuildingCode.REFECTORY} /></li>
      <li>Rechercher <EntityLink kind="technology" code={TechnologyCode.RATIONING} /> ou <EntityLink kind="technology" code={TechnologyCode.FIELD_RATIONS} /></li>
      <li>Acheter des champignons à la Bourse</li>
    </ul>
  </>
)

/** Units lost, grouped by place. */
const Losses: React.FC<{ losses: UpkeepLoss[] }> = ({ losses }) => {
  const places = new Map<string, UpkeepLoss[]>()
  for (const loss of losses) {
    const key = [ loss.coordinates.x, loss.coordinates.y ].join(':')
    places.set(key, [ ...(places.get(key) ?? []), loss ])
  }
  return (
    <>
      <h2 className="details-section">Unités parties</h2>
      {[ ...places.entries() ].map(([ key, lines ], index) => (
        <div key={key} className="space-y-1">
          <p className="m-0"><CoordinatesLink coordinates={lines[0].coordinates} /></p>
          <ReportTroopList lines={lines} own label={`Unités parties, lieu ${index + 1}`} />
        </div>
      ))}
    </>
  )
}

const span = (from: number | null, to: number | null): string | null =>
  from !== null && to !== null && to > from ? formatDuration(Math.round((to - from) / 1000)) : null

/**
 * `upkeep` report (slice 077 §7) through the 075 layout: low reserves, shortage, desertions, supply restored. A row
 * without metadata falls back to the generic view.
 */
export const upkeepView: ReportBuilder = (report, context) => {
  const upkeep = report.upkeep
  if (!upkeep) return null
  switch (upkeep.kind) {
  case 'low_reserves':
    return {
      headline: upkeep.reserves_hours !== null
        ? `Vivres : vos réserves de champignons tiendront encore ${wholeHours(upkeep.reserves_hours)} h`
        : 'Vivres : vos réserves de champignons baissent',
      tone: 'alert',
      facts: figureFacts(upkeep),
      actions: upkeepActions(context, true),
      details: (
        <>
          <p>Vos villes produisent moins de champignons que l&apos;armée n&apos;en mange : les réserves baissent.</p>
          <Levers />
        </>
      ),
    }
  case 'shortage':
    return {
      headline: 'Pénurie de vivres : l\'entretien de l\'armée n\'est plus payé en entier',
      tone: 'failure',
      facts: [
        ...figureFacts(upkeep),
        ...(upkeep.desertion_from !== null ? [ { label: 'Premières désertions', value: <GameTime at={upkeep.desertion_from} /> } ] : []),
      ],
      actions: upkeepActions(context, true),
      details: (
        <>
          <p>Vos réserves de champignons sont vides. Après 6 heures de pénurie, des unités stationnées désertent peu à peu.</p>
          <Levers />
        </>
      ),
    }
  case 'desertion': {
    const total = upkeep.losses.reduce((sum, loss) => sum + loss.count, 0)
    const ongoing = upkeep.desertion_rate_per_hour !== null
    const period = span(upkeep.period_start, upkeep.period_end)
    const facts: ReportFact[] = [ { label: 'Unités parties', value: plural(total, 'unité', 'unités') } ]
    if (period) facts.push({ label: 'Période', value: period })
    if (upkeep.coverages.length > 0) facts.push({ label: 'Entretien couvert', value: upkeep.coverages.map(percent).join(', ') })
    facts.push({
      label: 'Prévision',
      value: upkeep.desertion_rate_per_hour !== null
        ? `environ ${percent(upkeep.desertion_rate_per_hour)} des unités stationnées par heure`
        : 'la pénurie est terminée',
    })
    return {
      headline: `Désertions : ${plural(total, 'unité a', 'unités ont')} quitté vos rangs faute de vivres`,
      tone: ongoing ? 'failure' : 'neutral',
      facts,
      actions: upkeepActions(context, ongoing),
      details: (
        <>
          <Losses losses={upkeep.losses} />
          {ongoing && <Levers />}
        </>
      ),
    }
  }
  case 'restored': {
    const lasted = span(upkeep.shortage_since, upkeep.period_end)
    return {
      headline: 'Ravitaillement rétabli : vos troupes sont de nouveau nourries',
      tone: 'success',
      facts: [
        ...(lasted ? [ { label: 'Durée de la pénurie', value: lasted } ] : []),
        { label: 'Unités désertées', value: formatInteger(upkeep.total_deserted) },
      ],
      actions: upkeepActions(context, false),
    }
  }
  default:
    return null
  }
}
