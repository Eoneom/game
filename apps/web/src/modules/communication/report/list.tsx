import { GameTime } from '#ui/game-time'
import { ReportTypeLabels } from '#communication/report/translations'
import { CoordinatesLink } from '#ui/coordinates-link'
import { Button } from '#ui/button'
import { EmptyState, Loading } from '#ui/state'
import { ReportItem } from '#types'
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

export const ReportList: React.FC<Props> = ({
  reports,
  loading = false,
  currentPage,
  total,
  pageSize,
  wasReadFilter,
  unreadCount,
  markAllPending,
  onPageChange,
  onFilterChange,
  onReportSelect,
  onMarkAllAsRead,
}) => {
  const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0
  const canPrev = currentPage > 1
  const canNext = totalPages > 0 && currentPage < totalPages

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {FILTERS.map(({ label, value }) => (
            <button
              key={label}
              type="button"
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
        {reports.map(report => (
          <li
            key={report.id}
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
                  {/* Unread is told in words too, not only by the amber glow. */}
                  {report.was_read ? null : <span className="ml-2 font-semibold normal-case tracking-normal text-amber">· non lu</span>}
                </span>
                <time dateTime={new Date(report.recorded_at).toISOString()}>
                  <GameTime at={report.recorded_at} />
                </time>
              </span>
            </button>
            {/* Outside the button: links cannot sit inside it (slice 067). */}
            <p className="m-0 flex items-center gap-2 px-2 pb-2 text-body">
              <CoordinatesLink coordinates={report.origin} />
              <span aria-hidden>→</span>
              <span className="sr-only">vers</span>
              <CoordinatesLink coordinates={report.destination} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
