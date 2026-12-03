import React from 'react'
import { ReportSpyDetectedMetadata, ReportSpyMetadata } from '@eoneom/api-client'

import { Report } from '#types'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { DefenseTranslations } from '#defense/translations'
import { defenseImageSrc } from '#defense/image'
import { EntityLink } from '#ui/entity-link'
import { isGuildExclusiveCode } from '#guild/art'
import { FactionTranslations } from '#faction/translations'
import { CombatStrategyLabels } from '#movement/translations'
import { ReportTypeLabels } from '#communication/report/translations'
import {
  formatSpyRoll,
  OutpostTypeLabels,
  spyOutcomeLabel,
} from '#communication/report/spy-translations'
import { SpyTargetLabel } from '#communication/report/spy-target-label'
import { spyWreckageLine } from '#communication/report/wreckage'
import { improvementLine } from '#terraform/format'
import { PlayerLink } from '#player/link'
import { artImageProps } from '#ui/art-image'

/** Regular buildings and technologies are in every city's catalogue; a guild exclusive may not be (plain text). */
const ownCatalogue = (code: string): null | undefined => isGuildExclusiveCode(code) ? null : undefined

const SpyIntel: React.FC<{ spy: ReportSpyMetadata }> = ({ spy }) => (
  <>
    {spy.troops && (
      <>
        <h2 className="details-section">Troupes sur place</h2>
        {spy.troops.length ? (
          <ul>
            {spy.troops.map(troop => (
              <li key={troop.code} className="flex items-center gap-2">
                <img {...artImageProps(troopImageSrc(troop.code), 32)} alt={TroopTranslations[troop.code].name} className="h-8 w-8" />
                {TroopTranslations[troop.code].name} × {troop.count}
              </li>
            ))}
          </ul>
        ) : <p className="details-meta">Aucune troupe</p>}
      </>
    )}
    {spy.defenses && (
      <>
        <h2 className="details-section">Défenses</h2>
        {spy.defenses.length ? (
          <ul>
            {spy.defenses.map(defense => (
              <li key={defense.code} className="flex items-center gap-2">
                <img {...artImageProps(defenseImageSrc(defense.code), 32)} alt={DefenseTranslations[defense.code].name} className="h-8 w-8" />
                {DefenseTranslations[defense.code].name} × {defense.count}
              </li>
            ))}
          </ul>
        ) : <p className="details-meta">Aucune défense</p>}
      </>
    )}
    {spy.default_strategy && (
      <p className="details-meta">Stratégie de la garnison : {CombatStrategyLabels[spy.default_strategy]}</p>
    )}
    {spy.resources && (
      <p className="details-meta">
        Stock : <ResourceList amounts={{ ...spy.resources, water: spy.resources.water ?? 0 }} zeros />
      </p>
    )}
    {spy.outpost_type && (
      <p className="details-meta">Type d&apos;avant-poste : {OutpostTypeLabels[spy.outpost_type]}</p>
    )}
    {spy.buildings && (
      <>
        <h2 className="details-section">Bâtiments</h2>
        <ul>
          {spy.buildings.map(building => (
            <li key={building.code}><EntityLink kind="building" code={building.code} cityId={ownCatalogue(building.code)} /> — niveau {building.level}</li>
          ))}
        </ul>
      </>
    )}
    {spy.technologies && (
      <>
        <h2 className="details-section">Technologies</h2>
        {spy.technologies.length ? (
          <ul>
            {spy.technologies.map(technology => (
              <li key={technology.code}><EntityLink kind="technology" code={technology.code} cityId={ownCatalogue(technology.code)} /> — niveau {technology.level}</li>
            ))}
          </ul>
        ) : <p className="details-meta">Aucune technologie</p>}
      </>
    )}
  </>
)

export const SpyReportDetails: React.FC<{ report: Report, spy: ReportSpyMetadata }> = ({ report, spy }) => {
  const roll = formatSpyRoll(spy)
  return (
    <LayoutDetailsContent>
      <h1>{ReportTypeLabels[report.type]}</h1>
      <p className="details-meta">
        <CoordinatesLink coordinates={report.origin} /> → <CoordinatesLink coordinates={report.destination} />
      </p>
      <p className="details-meta">Cible : <SpyTargetLabel target={spy.target} /></p>
      <p className="details-meta">Résultat : {spyOutcomeLabel(spy)}</p>
      {roll && <p className="details-meta">{roll}</p>}
      {spy.scouts_lost > 0 && <p className="details-meta">Éclaireurs perdus : {spy.scouts_lost}</p>}
      {spy.success && <SpyIntel spy={spy} />}
      {spy.success && spyWreckageLine(spy.wreckage) && <p className="details-meta">{spyWreckageLine(spy.wreckage)}</p>}
      {spy.success && improvementLine(spy.improvement) && <p className="details-meta">{improvementLine(spy.improvement)}</p>}
      {spy.success && spy.relics && (
        <p className="details-meta">
          {spy.relics.length > 0
            ? <>Reliques dans la ville : {spy.relics.map(relic => `✦ ${relic.name}`).join(', ')}</>
            : 'Aucune relique dans la ville.'}
        </p>
      )}
    </LayoutDetailsContent>
  )
}

export const SpyDetectedReportDetails: React.FC<{ report: Report, spyDetected: ReportSpyDetectedMetadata }> = ({
  report,
  spyDetected,
}) => (
  <LayoutDetailsContent>
    <h1>{ReportTypeLabels[report.type]}</h1>
    <p className="details-meta">
      Espion : <PlayerLink id={spyDetected.spy_owner.id} name={spyDetected.spy_owner.name} />
      {' '}({FactionTranslations[spyDetected.spy_owner.faction_code].name})
    </p>
    <p className="details-meta">Lieu visé : <SpyTargetLabel target={spyDetected.target} /></p>
    <p className="details-meta">Éclaireurs ennemis détruits : {spyDetected.scouts_destroyed}</p>
  </LayoutDetailsContent>
)
