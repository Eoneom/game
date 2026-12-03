import { ExchangeSide, ReportType, exchange_lot_size } from '@eoneom/api-client'
import { Report } from '#types'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import React from 'react'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { CoordinatesLink } from '#ui/coordinates-link'
import { EntityLink } from '#ui/entity-link'
import { GameTime } from '#ui/game-time'
import { ResourceLabel } from '#ui/resource/resource-label'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'
import { CombatStrategyLabels } from '#movement/translations'
import {
  confederationDefenseLines,
  defenseLosses,
  formatBattleTerrain,
  formatCombatModifiers,
  formatShieldReduction,
  regrowthLines,
  ReportTypeLabels,
  battleReportTitle,
  encounterLine,
} from '#communication/report/translations'
import { DefenseTranslations } from '#defense/translations'
import { defenseImageSrc } from '#defense/image'
import { SpyDetectedReportDetails, SpyReportDetails } from '#communication/report/spy-details'
import { PlayerLink } from '#player/link'
import {
  BattleWreckageSection,
  CollectReportDetails,
  explorationWreckageLine,
} from '#communication/report/wreckage'
import { ExpeditionReportDetails } from '#communication/report/expedition-details'
import { RelicReportDetails, battleRelicLines } from '#communication/report/relic-details'
import { CaravanReportDetails, WorldEventReportDetails } from '#communication/report/world-event-details'
import { GuildReportDetails } from '#communication/report/guild-details'
import { TerraformReportDetails } from '#terraform/report-details'
import { ContactReportDetails, ReportMapSection } from '#communication/report/map-details'
import { TerritoryPassageReportDetails } from '#territory/report-details'
import { TerritoryPostReportDetails } from '#territory/post-report-details'
import { InterceptionReportDetails } from '#communication/report/interception-details'
import {
  OccupationReportDetails,
  OccupationSabotageReportDetails,
  battleOccupationLines,
  militiaLossLine,
} from '#communication/report/occupation-details'
import { rebaseReasonLine } from '#territory/format'
import { artImageProps } from '#ui/art-image'
import { ExchangeResourceLabels, ExchangeSideLabels } from '#exchange/translations'
import { ExchangeLots, ExchangePrice } from '#exchange/amounts'

interface Props {
  report?: Report
}

/** `water` (slice 035) may be absent from reports written before it existed. */
type ReportResources = { plastic: number; mushroom: number; plasma: number; water?: number }

const hasResources = (resources: ReportResources) =>
  resources.plastic > 0 || resources.mushroom > 0 || resources.plasma > 0 || (resources.water ?? 0) > 0

/** Amounts of a report with their icons (slice 067). */
const Amounts: React.FC<{ resources: ReportResources, empty?: React.ReactNode }> = ({ resources, empty }) => (
  <ResourceList amounts={resources} empty={empty} />
)

/** « origin → destination » of a report, both as coordinates links. */
const ReportRoute: React.FC<{ report: Report }> = ({ report }) => (
  <p className="details-meta">
    <CoordinatesLink coordinates={report.origin} /> <span aria-hidden>→</span><span className="sr-only">vers</span> <CoordinatesLink coordinates={report.destination} />
  </p>
)

const winnerLabel = (winner: string) => {
  if (winner === 'attacker') return 'Attaquant'
  if (winner === 'defender') return 'Défenseur'
  return 'Match nul'
}

export const ReportDetails: React.FC<Props> = ({ report }) => {
  if (!report) {
    return null
  }

  if (report.type === ReportType.SPY && report.spy) {
    return <SpyReportDetails report={report} spy={report.spy} />
  }

  if (report.type === ReportType.SPY_DETECTED && report.spy_detected) {
    return <SpyDetectedReportDetails report={report} spyDetected={report.spy_detected} />
  }

  if (report.type === ReportType.EXPEDITION && report.expedition) {
    return <ExpeditionReportDetails report={report} expedition={report.expedition} />
  }

  if (report.type === ReportType.RELIC && report.relic) {
    return <RelicReportDetails report={report} relic={report.relic} />
  }

  if (report.type === ReportType.WORLD_EVENT && report.world_event) {
    return <WorldEventReportDetails report={report} metadata={report.world_event} />
  }

  if (report.type === ReportType.GUILD && report.guild) {
    return <GuildReportDetails report={report} guild={report.guild} />
  }

  if (report.type === ReportType.CARAVAN && report.caravan) {
    return <CaravanReportDetails report={report} caravan={report.caravan} />
  }

  if (report.type === ReportType.TERRITORY_PASSAGE && report.territory_passage) {
    return <TerritoryPassageReportDetails passage={report.territory_passage} />
  }

  if (report.type === ReportType.TERRITORY_POST && report.territory_post) {
    return <TerritoryPostReportDetails post={report.territory_post} />
  }

  if (report.type === ReportType.INTERCEPTION && report.interception) {
    return <InterceptionReportDetails interception={report.interception} />
  }

  if (report.type === ReportType.OCCUPATION && report.occupation) {
    return <OccupationReportDetails occupation={report.occupation} />
  }

  if (report.type === ReportType.OCCUPATION_SABOTAGE && report.occupation_sabotage) {
    return <OccupationSabotageReportDetails sabotage={report.occupation_sabotage} />
  }

  if (report.type === ReportType.CONTACT && report.contact) {
    return <ContactReportDetails report={report} contact={report.contact} />
  }

  if (report.type === ReportType.COLLECT) {
    return <CollectReportDetails report={report} />
  }

  if (report.type === ReportType.EXPLORATION) {
    // The report's resources hold the wreckage seen on the explored cell (slice 048).
    const wreckage_line = explorationWreckageLine(report.resources)
    return (
      <LayoutDetailsContent>
        <h1>{ReportTypeLabels[report.type]}</h1>
        <h2 className="details-section">Source : <CoordinatesLink coordinates={report.origin} /></h2>
        <h2 className="details-section">Destination : <CoordinatesLink coordinates={report.destination} /></h2>
        {wreckage_line && <p className="details-meta">{wreckage_line}</p>}
        {report.map && <ReportMapSection map={report.map} />}
        <h2 className="details-section">Troupes</h2>
        <ul>
          {report.troops.map(troop => <li key={troop.code}><EntityLink kind="troop" code={troop.code} /> {troop.count}</li>)}
        </ul>
      </LayoutDetailsContent>
    )
  }

  if (report.type === ReportType.TRADE && report.trade) {
    const trade = report.trade
    const sent: ReportResources = trade.side === ExchangeSide.SELL
      ? { plastic: 0, mushroom: 0, plasma: 0, water: 0, [trade.resource]: trade.lots * exchange_lot_size[trade.resource] }
      : { plastic: 0, mushroom: 0, plasma: 0, water: trade.lots * trade.price }
    const at = (timestamp: number) => <GameTime at={timestamp} />
    return (
      <LayoutDetailsContent>
        <h1>{ReportTypeLabels[report.type]} : {ExchangeSideLabels[trade.side].toLowerCase()} de {ExchangeResourceLabels[trade.resource].toLowerCase()}</h1>
        <p className="details-meta">
          <ExchangeLots resource={trade.resource} lots={trade.lots} /> à <ExchangePrice price={trade.price} />, avec {trade.counterparty_name}.
        </p>
        <p className="details-meta">
          Votre ville : {trade.city.name} <CoordinatesLink coordinates={trade.city.coordinates} /> · ville partenaire :{' '}
          {trade.counterparty_city.name} <CoordinatesLink coordinates={trade.counterparty_city.coordinates} />
        </p>
        <p className="details-meta">Vous envoyez <Amounts resources={sent} />, arrivée {at(trade.outgoing_arrive_at)}.</p>
        <p className="details-meta">Vous recevez <Amounts resources={report.resources} />, arrivée {at(trade.incoming_arrive_at)}.</p>
        {trade.refunded_water > 0 && (
          <p className="details-meta">
            Différence avec votre prix limite rendue à votre stock : <ResourceAmount resource="water" amount={trade.refunded_water} />.
          </p>
        )}
        <p className="details-meta">Les convois de la bourse ne peuvent pas être interceptés.</p>
        <h2 className="details-section">Transporteurs envoyés</h2>
        <ul>
          {report.troops.map(troop => (
            <li key={troop.code} className="flex items-center gap-2">
              <img
                {...artImageProps(troopImageSrc(troop.code), 32)}
                alt={TroopTranslations[troop.code].name}
                className="h-8 w-8"
              />
              <EntityLink kind="troop" code={troop.code} /> × {troop.count}
            </li>
          ))}
        </ul>
      </LayoutDetailsContent>
    )
  }

  // Slice 060: a terraforming run finished or an order cancelled.
  if (report.type === ReportType.TERRAFORM) {
    return <TerraformReportDetails title={ReportTypeLabels[report.type]} destination={report.destination} terraform={report.terraform} />
  }

  // Slice 061: an ally's resource route unloaded in the city.
  if (report.type === ReportType.DELIVERY) {
    return (
      <LayoutDetailsContent>
        <h1>{ReportTypeLabels[report.type]}</h1>
        <ReportRoute report={report} />
        <p>
          Livraison de{' '}
          {report.delivery
            ? <PlayerLink id={report.delivery.sender_player_id} name={report.delivery.sender_name} />
            : 'un allié'}
          {' '}: <Amounts resources={report.resources} empty="rien" />
        </p>
        {report.delivery && <p className="details-meta">Route « {report.delivery.route_name} ». Le surplus repart avec les transporteurs.</p>}
      </LayoutDetailsContent>
    )
  }

  if (report.type === ReportType.REINFORCEMENT) {
    return (
      <LayoutDetailsContent>
        <h1>{ReportTypeLabels[report.type]}</h1>
        <ReportRoute report={report} />
        {report.reinforcement && (
          <p className="details-meta">
            <PlayerLink id={report.reinforcement.owner_player_id} name={report.reinforcement.owner_name} /> a stationné des troupes dans votre ville. Elles défendent avec votre
            garnison ; seul leur propriétaire peut les rappeler.
          </p>
        )}
        <h2 className="details-section">Troupes stationnées</h2>
        <ul>
          {report.troops.map(troop => (
            <li key={troop.code} className="flex items-center gap-2">
              <img
                {...artImageProps(troopImageSrc(troop.code), 32)}
                alt={TroopTranslations[troop.code].name}
                className="h-8 w-8"
              />
              <EntityLink kind="troop" code={troop.code} /> × {troop.count}
            </li>
          ))}
        </ul>
      </LayoutDetailsContent>
    )
  }

  if (report.type === ReportType.BATTLE && report.battle) {
    const battle = report.battle
    const attacker_modifiers = formatCombatModifiers(battle.attacker_modifiers)
    const defender_modifiers = formatCombatModifiers(battle.defender_modifiers)
    const destroyed_defenses = defenseLosses(battle.casualties_defender)
    const has_plasma = battle.round_summaries.some(row => (row.defender_plasma_spent ?? 0) > 0)
    const has_shield = battle.round_summaries.some(row => (row.shield_reduction ?? 0) > 0)
    const has_spores = battle.round_summaries.some(row => (row.spore_reduction ?? 0) > 0)
    const has_barbed_wire = battle.round_summaries.some(row => (row.barbed_wire_reduction ?? 0) > 0)
    const regrowth = battle.perspective === 'defender' ? regrowthLines(battle.outcome.regrown_defenses) : []
    const confederation_lines = confederationDefenseLines(battle.round_summaries)
    const occupation_lines = battleOccupationLines(battle.outcome.occupation, Date.now())
    const militia_line = militiaLossLine(battle.casualties_defender)
    return (
      <LayoutDetailsContent>
        <h1>{battleReportTitle({ context: battle.context, perspective: battle.perspective, cell: report.destination }) ?? ReportTypeLabels[report.type]}</h1>
        {battle.encounter && <p className="details-meta">{encounterLine(battle.perspective, battle.encounter)}</p>}
        {battle.outcome.world_event && <p className="details-meta text-danger">{battle.outcome.world_event.label}</p>}
        <ReportRoute report={report} />
        {report.battle_players && (
          <p className="details-meta">
            <PlayerLink id={battle.attacker_player_id} name={report.battle_players.attacker_name} />
            {' '}contre <PlayerLink id={battle.defender_player_id} name={report.battle_players.defender_name} />
          </p>
        )}
        {battle.perspective === 'reinforcement' && (
          <p className="details-meta">Vos renforts défendaient une ville alliée.</p>
        )}
        <p className="details-meta">Résultat : {winnerLabel(battle.winner)}</p>
        <p className="details-meta">
          Stratégies — attaquant : {CombatStrategyLabels[battle.attacker_strategy]} ;
          défenseur : {CombatStrategyLabels[battle.defender_strategy]}
        </p>
        {battle.terrain && <p className="details-meta">{formatBattleTerrain(battle.terrain)}</p>}
        {(attacker_modifiers || defender_modifiers) && (
          <p className="details-meta">
            Modificateurs — attaquant : {attacker_modifiers ?? 'aucun'} ;
            {battle.perspective === 'reinforcement' ? 'vos renforts' : 'défenseur'} : {defender_modifiers ?? 'aucun'}
          </p>
        )}
        {hasResources(report.resources) && (
          <p className="details-meta">Butin : <Amounts resources={report.resources} /></p>
        )}
        {battle.perspective === 'defender' && battle.sheltered && hasResources(battle.sheltered) && (
          <p className="details-meta">Protégé par l&apos;abri : <Amounts resources={battle.sheltered} /></p>
        )}
        <h2 className="details-section">Pertes (votre camp)</h2>
        <ul>
          {report.troops.map(troop => (
            <li key={troop.code} className="flex items-center gap-2">
              <img
                {...artImageProps(troopImageSrc(troop.code), 32)}
                alt={TroopTranslations[troop.code].name}
                className="h-8 w-8"
              />
              <EntityLink kind="troop" code={troop.code} /> × {troop.count}
            </li>
          ))}
        </ul>
        {destroyed_defenses.length > 0 && (
          <>
            <h2 className="details-section">
              {battle.perspective === 'defender'
                ? 'Défenses détruites'
                : battle.perspective === 'reinforcement' ? 'Défenses alliées détruites' : 'Défenses ennemies détruites'}
            </h2>
            <ul>
              {destroyed_defenses.map(defense => (
                <li key={defense.code} className="flex items-center gap-2">
                  <img
                    {...artImageProps(defenseImageSrc(defense.code), 32)}
                    alt={DefenseTranslations[defense.code].name}
                    className="h-8 w-8"
                  />
                  <EntityLink kind="defense" code={defense.code} cityId={battle.perspective === 'attacker' ? null : undefined} /> × {defense.count}
                </li>
              ))}
            </ul>
          </>
        )}
        <h2 className="details-section">Tours ({battle.rounds_played})</h2>
        <table className="w-full text-body">
          <thead>
            <tr>
              <th>Tour</th>
              <th>Att. (attaque / vie)</th>
              <th>Déf. (attaque / vie)</th>
              {has_plasma && <th><ResourceLabel resource="plasma">dépensé</ResourceLabel></th>}
              {has_shield && <th>Bouclier</th>}
              {has_spores && <th>Spores</th>}
              {has_barbed_wire && <th>Barbelés</th>}
            </tr>
          </thead>
          <tbody>
            {battle.round_summaries.map(row => (
              <tr key={row.round}>
                <td>{row.round}</td>
                <td>{row.attacker_attack_pool} / {row.attacker_life_pool}</td>
                <td>{row.defender_attack_pool} / {row.defender_life_pool}</td>
                {has_plasma && <td>{row.defender_plasma_spent ?? 0}</td>}
                {has_shield && <td>{formatShieldReduction(row.shield_reduction) ?? '—'}</td>}
                {has_spores && <td>{formatShieldReduction(row.spore_reduction) ?? '—'}</td>}
                {has_barbed_wire && <td>{formatShieldReduction(row.barbed_wire_reduction) ?? '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {battle.outcome.wreckage && <BattleWreckageSection wreckage={battle.outcome.wreckage} report={report} />}
        <ul className="mt-4 text-body text-amber-dim">
          {battle.outcome.occupied && <li>Occupation réussie</li>}
          {militia_line && <li>{militia_line}</li>}
          {occupation_lines.map(line => <li key={line}>{line}</li>)}
          {battle.outcome.loot_applied && <li>{battle.outcome.world_event ? 'Butin emporté par la horde' : 'Butin prélevé'}</li>}
          {battle.outcome.destroyed_temp_outpost && <li>Avant-poste temporaire détruit</li>}
          {battle.outcome.attacker_retreated && <li>Retraite de l&apos;attaquant</li>}
          {regrowth.map(line => <li key={line}>{line}</li>)}
          {confederation_lines.map(line => <li key={line}>{line}</li>)}
          {battleRelicLines(battle.outcome.relics).map(line => <li key={line}>Relique — {line}</li>)}
        </ul>
      </LayoutDetailsContent>
    )
  }

  return <LayoutDetailsContent>
    <h1>{ReportTypeLabels[report.type]}</h1>
    {/* Slice 065: why a `base` came back. */}
    {report.type === ReportType.REBASE && <p className="details-meta">{rebaseReasonLine(report.rebase)}</p>}
    <h2 className="details-section">Source : <CoordinatesLink coordinates={report.origin} /></h2>
    <h2 className="details-section">Destination : <CoordinatesLink coordinates={report.destination} /></h2>
    {hasResources(report.resources) && (
      <p className="details-meta">
        Ressources transportées : <Amounts resources={report.resources} />
      </p>
    )}
    {hasResources(report.remaining_resources) && (
      <p className="details-meta">
        Ressources restantes renvoyées à l&apos;origine : <Amounts resources={report.remaining_resources} />
      </p>
    )}
    <h2 className="details-section">Troupes</h2>
    <ul>
      {
        report.troops.map(troop => <li key={troop.code}>
          <EntityLink kind="troop" code={troop.code} /> {troop.count}
        </li>)
      }
    </ul>
  </LayoutDetailsContent>
}
