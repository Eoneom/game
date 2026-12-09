import { GameTime } from '#ui/game-time'
import { ReportOutcomeLabels, ReportTypeLabels } from '#communication/report/translations'
import { Button } from '#ui/button'
import { EmptyState, Loading } from '#ui/state'
import { LocationLabel, type LocationDirectory } from '#movement/location-label'
import { EMPTY_DIRECTORY } from '#communication/report/context'
import { ReportItem } from '#types'
import type { ReportOutcome } from '@eoneom/api-client'
import classNames from 'classnames'
import React from 'react'

export type ReportReadFilter = boolean | undefined

interface Props {
  reports: ReportItem[]
  /** The first page is on its way. */
  loading?: boolean
  currentPage: number
  total: number
  pageSize: number
  wasReadFilter: ReportReadFilter
  unreadCount: number
  markAllPending: boolean
  /** Places the rows can name (slice 075): own cities and outposts, allied cities. */
  directory?: LocationDirectory
  onPageChange: (page: number) => void
  onFilterChange: (filter: ReportReadFilter) => void
  onReportSelect: (reportId: string) => void
  onMarkAllAsRead: () => void
}

const FILTERS: { label: string; value: ReportReadFilter }[] = [
  { label: 'Tous', value: undefined },
  { label: 'Non lus', value: false },
  { label: 'Lus', value: true },
]

const EMPTY_SENTENCES: Record<string, string> = {
  undefined: 'Aucun rapport.',
  false: 'Aucun rapport non lu.',
  true: 'Aucun rapport lu.',
}

/** The outcome word's colour (slice 075 §2); the word always carries the meaning. */
const OUTCOME_CLASSES: Record<ReportOutcome, string> = {
  victory: 'text-terminal',
  defeat: 'text-danger',
  draw: 'text-amber',
  success: 'text-terminal',
  failure: 'text-danger',
  cancelled: 'text-amber',
}

const GroupHeading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <li className="list-none pt-1">
    <h2 className="m-0 text-caption uppercase tracking-wider text-label">{children}</h2>
  </li>
)

export const ReportList: React.FC<Props> = ({
  reports,
  loading = false,
  currentPage,
  total,
  pageSize,
  wasReadFilter,
  unreadCount,
  markAllPending,
  directory = EMPTY_DIRECTORY,
  onPageChange,
  onFilterChange,
  onReportSelect,
  onMarkAllAsRead,
}) => {
  const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0
  const canPrev = currentPage > 1
  const canNext = totalPages > 0 && currentPage < totalPages
  // « Tous » is unread first (slice 075): a heading names each group of the page, at its first row.
  const grouped = wasReadFilter === undefined
  const firstUnread = grouped ? reports.findIndex(report => !report.was_read) : -1
  const firstRead = grouped ? reports.findIndex(report => report.was_read) : -1

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {FILTERS.map(({ label, value }) => (
            <button
              key={label}
              type="button"
              aria-pressed={wasReadFilter === value}
              className={classNames(
                'rounded-sm border px-2 py-1 text-caption uppercase tracking-wider transition',
                wasReadFilter === value
                  ? 'neon-amber motion-safe-neon border-amber/50 bg-chrome text-amber'
                  : 'border-rust/40 text-amber-dim hover:border-rust hover:text-amber'
              )}
              onClick={() => onFilterChange(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {unreadCount > 0 && (
          <Button disabled={markAllPending} onClick={onMarkAllAsRead} variant="ghost">
            Tout marquer comme lu
          </Button>
        )}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 text-meta text-amber-dim">
          <p className="m-0">
            Page {currentPage}/{totalPages}
          </p>
          <div className="flex gap-1">
            <Button disabled={!canPrev} onClick={() => onPageChange(currentPage - 1)} variant="ghost">
              Précédente
            </Button>
            <Button disabled={!canNext} onClick={() => onPageChange(currentPage + 1)} variant="ghost">
              Suivante
            </Button>
          </div>
        </div>
      )}
      {loading ? <Loading /> : reports.length === 0 ? <EmptyState>{EMPTY_SENTENCES[String(wasReadFilter)]}</EmptyState> : null}
      <ul className="m-0 list-none space-y-2 p-0">
        {reports.map((report, index) => (
          <React.Fragment key={report.id}>
            {index === firstUnread && <GroupHeading>Non lus ({unreadCount})</GroupHeading>}
            {index === firstRead && <GroupHeading>Déjà lus</GroupHeading>}
            <li
              className={classNames(
                'rounded-sm border transition hover:border-amber/50',
                report.was_read
                  ? 'border-rust/30 bg-chrome/40 text-amber-dim'
                  : 'neon-amber motion-safe-neon border-amber/40 bg-chrome text-amber'
              )}
            >
              {/* A real button (accessibility pass): the clickable row was out of reach of the keyboard. */}
              <button
                type="button"
                className="block w-full cursor-pointer px-2 pb-1 pt-2 text-left"
                onClick={() => onReportSelect(report.id)}
              >
                <span className="flex justify-between gap-2 text-meta">
                  <span className="uppercase tracking-wider text-label">
                    {ReportTypeLabels[report.type]}
                    {report.outcome && (
                      <>
                        {' · '}
                        <span className={classNames('font-semibold', OUTCOME_CLASSES[report.outcome])}>{ReportOutcomeLabels[report.outcome]}</span>
                      </>
                    )}
                    {/* Unread is told in words too, not only by the amber glow. */}
                    {report.was_read ? null : <span className="ml-2 font-semibold normal-case tracking-normal text-amber">· non lu</span>}
                  </span>
                  <time dateTime={new Date(report.recorded_at).toISOString()}>
                    <GameTime at={report.recorded_at} />
                  </time>
                </span>
              </button>
              {/* Outside the button: links cannot sit inside it (slice 067). */}
              <p className="m-0 flex flex-wrap items-center gap-2 px-2 pb-2 text-body">
                <LocationLabel coordinates={report.origin} directory={directory} />
                <span aria-hidden>→</span>
                <span className="sr-only">vers</span>
                <LocationLabel coordinates={report.destination} directory={directory} />
              </p>
            </li>
          </React.Fragment>
        ))}
      </ul>
    </div>
  )
}
