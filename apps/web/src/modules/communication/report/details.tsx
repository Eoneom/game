import React from 'react'
import { ReportType } from '@eoneom/api-client'

import { Report } from '#types'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'
import { ReportTypeLabels } from '#communication/report/translations'
import { useReportContext } from '#communication/report/context'
import {
  hasResources,
  ReportBuilder,
  ReportFact,
  ReportTroopList,
  ReportView,
  ReportViewModel,
} from '#communication/report/layout'
import { battleView } from '#communication/report/views/battle'
import {
  baseView,
  collectView,
  deliveryView,
  explorationView,
  rebaseView,
  reinforcementView,
  transportView,
} from '#communication/report/views/movement'
import { caravanView, tradeView } from '#communication/report/views/trade'
import { spyDetectedView, spyView } from '#communication/report/spy-details'
import { interceptionView } from '#communication/report/interception-details'
import { contactView } from '#communication/report/map-details'
import { occupationSabotageView, occupationView } from '#communication/report/occupation-details'
import { expeditionView } from '#communication/report/expedition-details'
import { relicView } from '#communication/report/relic-details'
import { worldEventView } from '#communication/report/world-event-details'
import { guildView } from '#communication/report/guild-details'
import { upkeepView } from '#communication/report/upkeep-details'
import { terraformView } from '#terraform/report-details'
import { territoryPassageView } from '#territory/report-details'
import { territoryPostView } from '#territory/post-report-details'

/** One builder per Report type (slice 075 §3.2–§3.5). */
const BUILDERS: Record<ReportType, ReportBuilder> = {
  [ReportType.BATTLE]: battleView,
  [ReportType.SPY]: spyView,
  [ReportType.SPY_DETECTED]: spyDetectedView,
  [ReportType.EXPLORATION]: explorationView,
  [ReportType.BASE]: baseView,
  [ReportType.REBASE]: rebaseView,
  [ReportType.TRANSPORT]: transportView,
  [ReportType.COLLECT]: collectView,
  [ReportType.REINFORCEMENT]: reinforcementView,
  [ReportType.DELIVERY]: deliveryView,
  [ReportType.INTERCEPTION]: interceptionView,
  [ReportType.TRADE]: tradeView,
  [ReportType.CARAVAN]: caravanView,
  [ReportType.EXPEDITION]: expeditionView,
  [ReportType.RELIC]: relicView,
  [ReportType.WORLD_EVENT]: worldEventView,
  [ReportType.GUILD]: guildView,
  [ReportType.TERRAFORM]: terraformView,
  [ReportType.CONTACT]: contactView,
  [ReportType.TERRITORY_PASSAGE]: territoryPassageView,
  [ReportType.TERRITORY_POST]: territoryPostView,
  [ReportType.OCCUPATION]: occupationView,
  [ReportType.OCCUPATION_SABOTAGE]: occupationSabotageView,
  [ReportType.UPKEEP]: upkeepView,
}

/** A report whose metadata is missing: the type, the route, the amounts and the troops. */
const genericView = (report: Report): ReportViewModel => {
  const facts: ReportFact[] = [
    { label: 'Départ', value: <CoordinatesLink coordinates={report.origin} /> },
    { label: 'Destination', value: <CoordinatesLink coordinates={report.destination} /> },
  ]
  if (hasResources(report.resources)) facts.push({ label: 'Ressources', value: <ResourceList amounts={report.resources} /> })
  if (hasResources(report.remaining_resources)) facts.push({ label: 'Renvoyé', value: <ResourceList amounts={report.remaining_resources} /> })
  return {
    headline: ReportTypeLabels[report.type],
    tone: 'neutral',
    facts,
    details: report.troops.length > 0
      ? (
        <>
          <h2 className="details-section">Troupes</h2>
          <ReportTroopList lines={report.troops} own label="Troupes" />
        </>
      )
      : undefined,
  }
}

/** The Detail panel of a Report (slice 075 §3): its kind's builder rendered through the common layout. */
export const ReportDetails: React.FC<{ report?: Report }> = ({ report }) => {
  const context = useReportContext()
  if (!report) return null
  const view = BUILDERS[report.type]?.(report, context) ?? genericView(report)
  return <ReportView report={report} view={view} />
}
