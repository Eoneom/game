import React from 'react'
import { Link } from '@tanstack/react-router'
import classNames from 'classnames'
import type { Coordinates, DefenseCode, TroopCode } from '@eoneom/api-client'

import { Report } from '#types'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { CoordinatesLink } from '#ui/coordinates-link'
import { EntityLink } from '#ui/entity-link'
import { EntityThumb } from '#ui/entity-thumb'
import { GameTime } from '#ui/game-time'
import { Button } from '#ui/button'
import { useDetail } from '#ui/shell/detail'
import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { DefenseTranslations } from '#defense/translations'
import { defenseImageSrc } from '#defense/image'
import { formatInteger } from '#helpers/number'
import type { LocationDirectory } from '#movement/location-label'
import { ReportTypeLabels } from '#communication/report/translations'
import { useMarkReportUnread } from '#communication/report/hooks'
import type { ReportContext } from '#communication/report/context'

/** Headline colour (slice 075 §3.1): the words always carry the meaning, colour is never alone. */
export type ReportTone = 'success' | 'failure' | 'alert' | 'neutral'

export interface ReportFact {
  label: string
  value: React.ReactNode
}

/** A next step toward an existing screen (§3.6). */
export interface ReportAction {
  label: string
  to: string
  search?: Record<string, unknown>
}

export interface ReportViewModel {
  headline: React.ReactNode
  tone: ReportTone
  facts: ReportFact[]
  actions?: ReportAction[]
  /** The kind's remaining content, under « Détails ». */
  details?: React.ReactNode
  /** A picture under the key facts (relics). */
  hero?: React.ReactNode
}

/** `(report, context) => view`, `null` when the report lacks the metadata its kind needs (the generic view then). */
export type ReportBuilder = (report: Report, context: ReportContext) => ReportViewModel | null

/** At most six key facts per detail. */
const MAX_FACTS = 6

const TONE_CLASSES: Record<ReportTone, string> = {
  success: 'text-terminal',
  failure: 'text-danger',
  alert: 'text-danger',
  neutral: 'text-amber',
}

/** « 1 perte », « 14 pertes »; `zero` for 0 when given (« aucune perte »). */
export const plural = (count: number, one: string, many: string, zero?: string): string => {
  if (count === 0 && zero !== undefined) return zero
  return `${formatInteger(count)} ${count > 1 ? many : one}`
}

/** `water` (slice 035) may be absent from reports written before it existed. */
type ReportResources = { plastic: number, mushroom: number, plasma: number, water?: number }

export const hasResources = (resources: ReportResources | null | undefined): resources is ReportResources =>
  Boolean(resources) && Object.values(resources as ReportResources).some(amount => (amount ?? 0) > 0)

export const sumCounts = (lines: { count: number }[] | null | undefined): number =>
  (lines ?? []).reduce((total, line) => total + line.count, 0)

/** A place as a report names it: a city (own, allied or named in the report), an outpost, or a bare cell. */
type ResolvedPlace =
  | { kind: 'city', name: string, coordinates: Coordinates }
  | { kind: 'outpost', coordinates: Coordinates }
  | { kind: 'cell', coordinates: Coordinates }

const at = (coordinates: Coordinates) => (entry: { coordinates: Coordinates }) =>
  entry.coordinates.x === coordinates.x && entry.coordinates.y === coordinates.y

/**
 * Name lookup (§3.1): a name in the report first, then the directory (own cities and outposts, allied cities), then
 * the coordinates only. `outpost` says the report knows the place is an outpost.
 */
export const resolvePlace = (
  coordinates: Coordinates,
  directory: LocationDirectory,
  known: { name?: string | null, outpost?: boolean } = {}
): ResolvedPlace => {
  if (known.name) return { kind: 'city', name: known.name, coordinates }
  if (known.outpost) return { kind: 'outpost', coordinates }
  const city = directory.cities.find(at(coordinates))
  if (city) return { kind: 'city', name: city.name, coordinates }
  if (directory.outposts.some(at(coordinates))) return { kind: 'outpost', coordinates }
  const allied = directory.allied_cities.find(at(coordinates))
  if (allied) return { kind: 'city', name: `[${allied.tag}] ${allied.name}`, coordinates }
  return { kind: 'cell', coordinates }
}

/** « à Bourg-Sud », « à [TAG] Bourg-Sud », « à l'avant-poste (4, 7) », else « en (4, 7) ». */
export const placePhrase = (place: ResolvedPlace): React.ReactNode => {
  if (place.kind === 'city') return <>à {place.name}</>
  if (place.kind === 'outpost') return <>à l&apos;avant-poste <CoordinatesLink coordinates={place.coordinates} /></>
  return <>en <CoordinatesLink coordinates={place.coordinates} /></>
}

/** The matching facts value: « Bourg-Sud (4, 7) », « Avant-poste (4, 7) », else « (4, 7) ». */
export const ReportPlace: React.FC<{ place: ResolvedPlace }> = ({ place }) => {
  const link = <CoordinatesLink coordinates={place.coordinates} />
  if (place.kind === 'city') return <>{place.name} {link}</>
  if (place.kind === 'outpost') return <>Avant-poste {link}</>
  return link
}

type ReportUnitLine =
  | { kind?: 'troop', code: TroopCode, count: number }
  | { kind: 'defense', code: DefenseCode, count: number }

/**
 * The one troop list of the reports (slice 075, replaces six hand-built ones): thumb, name (an `EntityLink` for the
 * viewer's own units, the plain name for foreign ones) and « × N ».
 */
export const ReportTroopList: React.FC<{ lines: ReportUnitLine[], own: boolean, label?: string }> = ({ lines, own, label }) => (
  <ul aria-label={label} className="m-0 list-none space-y-1 p-0">
    {lines.map(line => {
      const defense = line.kind === 'defense'
      const name = defense ? DefenseTranslations[line.code].name : TroopTranslations[line.code].name
      return (
        <li key={`${line.kind ?? 'troop'}-${line.code}`} className="flex items-center gap-2">
          <EntityThumb src={defense ? defenseImageSrc(line.code) : troopImageSrc(line.code)} alt="" size="sm" />
          {own
            ? (defense ? <EntityLink kind="defense" code={line.code} /> : <EntityLink kind="troop" code={line.code} />)
            : <span>{name}</span>}
          <span className="font-mono tabular-nums text-ink">× {formatInteger(line.count)}</span>
        </li>
      )
    })}
  </ul>
)

const AnyLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, unknown>
  className?: string
  children: React.ReactNode
}>

const ACTION_CLASS = 'inline-block rounded-sm border border-rust/50 px-3 py-2 text-meta font-semibold uppercase tracking-wide text-amber-dim transition hover:border-rust hover:text-amber'

/** « Marquer comme non lu » (§1.2): closes the Detail panel first, which would otherwise mark it read again. */
const MarkUnreadButton: React.FC<{ reportId: string }> = ({ reportId }) => {
  const { close } = useDetail()
  const markUnread = useMarkReportUnread()
  return (
    <Button
      variant="ghost"
      disabled={markUnread.isPending}
      onClick={() => {
        close()
        markUnread.mutate(reportId)
      }}
    >
      Marquer comme non lu
    </Button>
  )
}

/**
 * The one detail layout of every report (slice 075 §3.1): eyebrow, Headline, Key facts, next steps, details, footer.
 */
export const ReportView: React.FC<{ report: Report, view: ReportViewModel }> = ({ report, view }) => {
  const facts = view.facts.slice(0, MAX_FACTS)
  return (
    <LayoutDetailsContent>
      <p className="text-meta uppercase tracking-wider text-label">
        {ReportTypeLabels[report.type]} ·{' '}
        <time dateTime={new Date(report.recorded_at).toISOString()}><GameTime at={report.recorded_at} /></time>
      </p>
      <h1 className={classNames(TONE_CLASSES[view.tone])} data-tone={view.tone}>{view.headline}</h1>
      {facts.length > 0 && (
        <dl aria-label="L'essentiel" className="m-0 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
          {facts.map(fact => (
            <React.Fragment key={fact.label}>
              <dt className="text-label">{fact.label}</dt>
              <dd className="m-0 text-ink">{fact.value}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {view.hero}
      {view.actions && view.actions.length > 0 && (
        <p className="flex flex-wrap gap-2">
          {view.actions.map(action => (
            <AnyLink key={action.label} to={action.to} search={action.search} className={ACTION_CLASS}>{action.label}</AnyLink>
          ))}
        </p>
      )}
      {view.details && (
        <>
          <h2>Détails</h2>
          {view.details}
        </>
      )}
      <div className="pt-2">
        <MarkUnreadButton reportId={report.id} />
      </div>
    </LayoutDetailsContent>
  )
}
