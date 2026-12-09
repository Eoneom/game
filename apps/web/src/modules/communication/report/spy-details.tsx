import React from 'react'
import type { ReportSpyMetadata, ReportSpyTarget } from '@eoneom/api-client'
import { spyOutcome } from '@server-core/communication/report/outcome'

import { CoordinatesLink } from '#ui/coordinates-link'
import { ResourceList } from '#ui/resource/resource-list'
import { EntityLink } from '#ui/entity-link'
import { isGuildExclusiveCode } from '#guild/art'
import { FactionTranslations } from '#faction/translations'
import { CombatStrategyLabels } from '#movement/translations'
import { movementSendPath } from '#movement/navigation'
import { formatInteger } from '#helpers/number'
import { formatSpyRoll, OutpostTypeLabels } from '#communication/report/spy-translations'
import { SpyTargetLabel } from '#communication/report/spy-target-label'
import { spyWreckageLine } from '#communication/report/wreckage'
import { improvementLine } from '#terraform/format'
import { PlayerLink } from '#player/link'
import {
  placePhrase,
  plural,
  ReportAction,
  ReportBuilder,
  ReportFact,
  ReportTroopList,
  resolvePlace,
  sumCounts,
} from '#communication/report/layout'
import type { ReportContext } from '#communication/report/context'

/** Regular buildings and technologies are in every city's catalogue; a guild exclusive may not be (plain text). */
const ownCatalogue = (code: string): null | undefined => isGuildExclusiveCode(code) ? null : undefined

/** The intel sections of a successful spy report (030), under « Détails ». */
const SpyIntel: React.FC<{ spy: ReportSpyMetadata }> = ({ spy }) => (
  <>
    {spy.troops && (
      <>
        <h2 className="details-section">Troupes sur place</h2>
        {spy.troops.length ? <ReportTroopList lines={spy.troops} own={false} label="Troupes sur place" /> : <p>Aucune troupe</p>}
      </>
    )}
    {spy.defenses && (
      <>
        <h2 className="details-section">Défenses</h2>
        {spy.defenses.length
          ? <ReportTroopList lines={spy.defenses.map(defense => ({ kind: 'defense' as const, ...defense }))} own={false} label="Défenses" />
          : <p>Aucune défense</p>}
      </>
    )}
    {spy.default_strategy && <p>Stratégie de la garnison : {CombatStrategyLabels[spy.default_strategy]}</p>}
    {spy.resources && <p>Stock : <ResourceList amounts={{ ...spy.resources, water: spy.resources.water ?? 0 }} zeros /></p>}
    {spy.outpost_type && <p>Type d&apos;avant-poste : {OutpostTypeLabels[spy.outpost_type]}</p>}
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
        ) : <p>Aucune technologie</p>}
      </>
    )}
    {spyWreckageLine(spy.wreckage) && <p>{spyWreckageLine(spy.wreckage)}</p>}
    {improvementLine(spy.improvement) && <p>{improvementLine(spy.improvement)}</p>}
    {spy.relics && (
      <p>
        {spy.relics.length > 0
          ? <>Reliques dans la ville : {spy.relics.map(relic => `✦ ${relic.name}`).join(', ')}</>
          : 'Aucune relique dans la ville.'}
      </p>
    )}
  </>
)

/** `{lieu}` of a spy target: a city name, « à l'avant-poste », « sur les troupes en (x, y) » for a field stack. */
const spyPlace = (target: ReportSpyTarget, context: ReportContext): React.ReactNode => {
  if (target.kind === 'field') return <>sur les troupes en <CoordinatesLink coordinates={target.coordinates} /></>
  return placePhrase(resolvePlace(target.coordinates, context.directory, {
    name: target.kind === 'city' ? target.name : null,
    outpost: target.kind === 'outpost',
  }))
}

/** What the tier revealed, in words. */
const revealed = (spy: ReportSpyMetadata): string[] => [
  spy.troops ? 'troupes' : null,
  spy.defenses || spy.default_strategy ? 'défenses et stratégie' : null,
  spy.resources ? 'stock' : null,
  spy.buildings || spy.technologies ? 'bâtiments et technologies' : null,
  spy.outpost_type ? 'type d\'avant-poste' : null,
].filter((part): part is string => part !== null)

const scouts = (count: number, verb: string): string => `${plural(count, 'éclaireur', 'éclaireurs')} ${verb}${count > 1 ? 's' : ''}`

/** `spy` (« Espionnage »): slice 075 §3.4. */
export const spyView: ReportBuilder = (report, context) => {
  const spy = report.spy
  if (!spy) return null
  const outcome = spyOutcome(spy)
  if (outcome === 'cancelled') {
    return {
      headline: <>Espionnage annulé : plus de cible en <CoordinatesLink coordinates={spy.target.coordinates} />, vos éclaireurs rentrent</>,
      tone: 'neutral',
      facts: [],
    }
  }
  const where = spyPlace(spy.target, context)
  const target_fact: ReportFact = { label: 'Cible', value: <SpyTargetLabel target={spy.target} /> }
  const roll = formatSpyRoll(spy)
  const send = (label: string, action: 'attack' | 'spy'): ReportAction | null => context.origin
    ? { label, to: movementSendPath(context.origin), search: { action, x: spy.target.coordinates.x, y: spy.target.coordinates.y } }
    : null
  if (outcome === 'failure') {
    return {
      headline: <>Espionnage échoué {where} : {scouts(spy.scouts_lost, 'perdu')}</>,
      tone: 'failure',
      facts: [
        target_fact,
        ...(spy.p_success !== null ? [ { label: 'Chance de réussite', value: `${Math.round(spy.p_success * 100)} %` } ] : []),
      ],
      actions: [ send('Espionner à nouveau', 'spy') ].filter((action): action is ReportAction => action !== null),
      details: <>{roll && <p>{roll}</p>}<p>Les éclaireurs ont été repérés et détruits.</p></>,
    }
  }
  const parts = revealed(spy)
  const facts: (ReportFact | null)[] = [
    target_fact,
    parts.length > 0 ? { label: 'Renseignement', value: parts.join(', ') } : null,
    spy.defenses ? { label: 'Défenses', value: formatInteger(sumCounts(spy.defenses)) } : null,
    spy.resources ? { label: 'Stock', value: <ResourceList amounts={{ ...spy.resources, water: spy.resources.water ?? 0 }} zeros /> } : null,
    spy.scouts_lost > 0 ? { label: 'Éclaireurs perdus', value: formatInteger(spy.scouts_lost) } : null,
  ]
  return {
    headline: spy.troops
      ? <>Espionnage réussi {where} : {plural(sumCounts(spy.troops), 'unité', 'unités')} sur place</>
      : <>Espionnage réussi {where} : renseignements obtenus</>,
    tone: 'success',
    facts: facts.filter((fact): fact is ReportFact => fact !== null),
    actions: [ send('Attaquer cette cible', 'attack'), send('Espionner à nouveau', 'spy') ].filter((action): action is ReportAction => action !== null),
    details: (
      <>
        {roll && <p>{roll}</p>}
        <SpyIntel spy={spy} />
      </>
    ),
  }
}

/** `spy_detected` (« Espion ennemi repoussé »): the target owner's side. */
export const spyDetectedView: ReportBuilder = (report, context) => {
  const detected = report.spy_detected
  if (!detected) return null
  const where = detected.target.kind === 'field'
    ? <>sur vos troupes en <CoordinatesLink coordinates={detected.target.coordinates} /></>
    : placePhrase(resolvePlace(detected.target.coordinates, context.directory, {
      name: detected.target.kind === 'city' ? detected.target.name : null,
      outpost: detected.target.kind === 'outpost',
    }))
  const count = detected.scouts_destroyed
  const spy_owner = <PlayerLink id={detected.spy_owner.id} name={detected.spy_owner.name} />
  return {
    headline: <>Espion repoussé {where} : {plural(count, 'éclaireur', 'éclaireurs')} de {spy_owner} détruit{count > 1 ? 's' : ''}</>,
    tone: 'success',
    facts: [
      { label: 'Espion', value: <>{spy_owner} ({FactionTranslations[detected.spy_owner.faction_code].name})</> },
      { label: 'Lieu visé', value: <SpyTargetLabel target={detected.target} /> },
    ],
  }
}
