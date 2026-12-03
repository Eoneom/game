import React, { useEffect, useId, useState } from 'react'
import classNames from 'classnames'
import {
  BUG_REPORT_NOTE_MAX_LENGTH,
  BUG_REPORT_OUTCOME_LABELS,
  BUG_REPORT_OUTCOMES,
  BugReportOutcome,
  type AdminBugReportDetail,
  type AdminBugReportStatusFilter,
  type BugReportClientError,
  type BugReportLocation,
} from '@eoneom/api-client'

import { translateError } from '#helpers/error-translations'
import { formatDate } from '#helpers/transform'
import { Button } from '#ui/button'
import { radioError, radioInfo } from '#ui/radio/store'
import {
  useAdminBugReport,
  useAdminBugReports,
  useCloseBugReport,
  useReopenBugReport,
} from '#admin/bug-reports/hooks'

export interface AdminBugReportsSearch {
  status?: AdminBugReportStatusFilter
  page?: number
  report?: string
}

const FILTERS: { value: AdminBugReportStatusFilter, label: string }[] = [
  { value: 'open', label: 'Ouverts' },
  { value: 'closed', label: 'Clôturés' },
  { value: 'all', label: 'Tous' },
]

const CLIENT_ERROR_KIND_LABELS: Record<BugReportClientError['kind'], string> = {
  error: 'Erreur',
  rejection: 'Promesse rejetée',
  api: 'Appel API',
}

const cellClass = 'border-b border-rust/30 px-2 py-1 text-left text-meta align-top'

const statusLabel = (report: { status: string, outcome: BugReportOutcome | null }): string => (
  report.status === 'open' ? 'Ouvert' : `Clôturé · ${report.outcome ? BUG_REPORT_OUTCOME_LABELS[report.outcome] : '—'}`
)

const locationLabel = (location: BugReportLocation | null | undefined): string => {
  if (!location) return '—'
  const where = location.coordinates ? ` (${location.coordinates.x}.${location.coordinates.y})` : ''
  return location.kind === 'city' ? `Ville ${location.name}${where}` : `Avant-poste ${location.type}${where}`
}

const Field: React.FC<{ label: string, children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[10rem_1fr] gap-2">
    <dt className="text-meta text-label">{label}</dt>
    <dd className="m-0 break-words text-meta text-ink">{children}</dd>
  </div>
)

const CloseForm: React.FC<{ report: AdminBugReportDetail }> = ({ report }) => {
  const [ outcome, setOutcome ] = useState<BugReportOutcome>(BugReportOutcome.FIXED)
  const [ note, setNote ] = useState('')
  const outcomeId = useId()
  const noteId = useId()
  const close = useCloseBugReport({
    onSuccess: () => {
      setNote('')
      radioInfo('Rapport clôturé, le joueur est prévenu')
    },
    onError: (err) => radioError(translateError(err.message)),
  })
  return (
    <form
      className="admin-surface-nested space-y-2 rounded-sm border border-rust/40 p-3"
      onSubmit={(event) => {
        event.preventDefault()
        close.mutate({ report_id: report.id, body: { outcome, ...(note.trim() ? { note: note.trim() } : {}) } })
      }}
    >
      <h3 className="m-0 text-title text-amber">Clôturer</h3>
      <div className="space-y-1">
        <label htmlFor={outcomeId} className="field-label">Issue</label>
        <select
          id={outcomeId}
          className="field-input"
          value={outcome}
          onChange={(event) => setOutcome(event.target.value as BugReportOutcome)}
        >
          {BUG_REPORT_OUTCOMES.map(value => <option key={value} value={value}>{BUG_REPORT_OUTCOME_LABELS[value]}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={noteId} className="field-label">Note pour le joueur (facultative)</label>
        <textarea
          id={noteId}
          className="field-input block w-full"
          rows={3}
          maxLength={BUG_REPORT_NOTE_MAX_LENGTH}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <Button type="submit" disabled={close.isPending}>Clôturer et prévenir le joueur</Button>
    </form>
  )
}

const Detail: React.FC<{ reportId: string }> = ({ reportId }) => {
  const { data: report, isPending, error } = useAdminBugReport(reportId)
  const reopen = useReopenBugReport({
    onSuccess: () => radioInfo('Rapport rouvert'),
    onError: (err) => radioError(translateError(err.message)),
  })
  if (isPending) return <p className="m-0 text-meta text-label">Chargement…</p>
  if (!report) return <p className="m-0 text-meta text-danger">{translateError(error?.message ?? 'bug-report:not-found')}</p>

  const context = report.context
  const viewport = context.viewport
  const errors = context.client_errors ?? []
  return (
    <article className="space-y-3" aria-label="Détail du rapport">
      <header className="space-y-1">
        <h2 className="m-0 text-title text-amber">Rapport du {formatDate(report.created_at)}</h2>
        <p className="m-0 text-meta text-amber-dim">
          {report.player
            ? <a href={`/player/${report.player.id}`} className="text-amber">{report.player.name}</a>
            : 'Joueur supprimé'}
          {' · '}{statusLabel(report)}
        </p>
      </header>
      <p className="m-0 max-w-[72ch] whitespace-pre-wrap break-words text-body text-ink">{report.description}</p>
      <dl className="m-0 space-y-1">
        <Field label="Page">{context.page || '—'}</Field>
        <Field label="Version du jeu">{context.build_id || '—'}</Field>
        <Field label="Version du serveur">{context.server?.server_version ?? '—'}</Field>
        <Field label="Lieu">{locationLabel(context.server?.location)}</Field>
        <Field label="Navigateur">{context.user_agent || '—'}</Field>
        <Field label="Écran">{viewport ? `${viewport.width} × ${viewport.height} (×${viewport.pixel_ratio})` : '—'}</Field>
        <Field label="Langue">{context.language || '—'}</Field>
        <Field label="Formulaire ouvert">{typeof context.occurred_at === 'number' ? formatDate(context.occurred_at) : '—'}</Field>
        {context.truncated && <Field label="Contexte">tronqué (plus de 16 Ko)</Field>}
      </dl>
      <section className="space-y-1">
        <h3 className="m-0 text-meta font-semibold uppercase tracking-wide text-label">Erreurs récentes ({errors.length})</h3>
        {errors.length === 0
          ? <p className="m-0 text-meta text-label">Aucune.</p>
          : (
            <ol className="m-0 list-none space-y-1 p-0">
              {errors.map((entry, index) => (
                <li key={index} className="text-meta text-ink">
                  <span className="text-label">{formatDate(entry.at)} · {CLIENT_ERROR_KIND_LABELS[entry.kind] ?? entry.kind} · </span>
                  <span className="break-words">{entry.message}</span>
                </li>
              ))}
            </ol>
          )}
      </section>
      <details>
        <summary className="cursor-pointer text-meta text-amber-dim">JSON brut</summary>
        <pre className="admin-surface-code m-0 mt-1 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-sm p-2 text-caption">
          {JSON.stringify(context, null, 2)}
        </pre>
      </details>
      {report.status === 'open' ? <CloseForm report={report} /> : (
        <section className="admin-surface-nested space-y-2 rounded-sm border border-rust/40 p-3">
          <p className="m-0 text-meta text-ink">
            Issue : <strong>{report.outcome ? BUG_REPORT_OUTCOME_LABELS[report.outcome] : '—'}</strong>
            {' · '}clôturé par {report.closed_by?.name ?? '—'}{report.closed_at ? ` le ${formatDate(report.closed_at)}` : ''}
          </p>
          {report.note && <p className="m-0 whitespace-pre-wrap text-meta text-amber-dim">Note : {report.note}</p>}
          <Button variant="ghost" disabled={reopen.isPending} onClick={() => reopen.mutate(report.id)}>Rouvrir</Button>
        </section>
      )}
    </article>
  )
}

/**
 * « Rapports de bug » on the operator console (slice 063 §4): the reports newest first with an open / closed / all
 * filter, and the selected report with its context, the close form or the outcome and « Rouvrir ».
 */
export const AdminBugReportsPage: React.FC<{
  search: AdminBugReportsSearch
  onNavigate: (next: AdminBugReportsSearch) => void
}> = ({ search, onNavigate }) => {
  const status = search.status ?? 'open'
  const page = search.page ?? 1
  const { data, isPending, error } = useAdminBugReports({ status, page })
  const [ lastPage, setLastPage ] = useState(1)
  useEffect(() => {
    if (data) setLastPage(Math.max(1, Math.ceil(data.total / data.page_size)))
  }, [ data ])

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="m-0 text-page text-amber">Rapports de bug</h1>
        <div className="flex gap-1" role="group" aria-label="Filtre">
          {FILTERS.map(filter => (
            <button
              key={filter.value}
              type="button"
              aria-pressed={status === filter.value}
              onClick={() => onNavigate({ status: filter.value, page: 1, report: search.report })}
              className={classNames(
                'cursor-pointer rounded-sm border px-2 py-1 text-meta transition',
                status === filter.value ? 'border-amber/60 text-amber' : 'border-rust/50 text-amber-dim hover:text-amber',
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="admin-surface-panel min-h-0 overflow-auto rounded-sm p-3">
          {isPending && <p className="m-0 text-meta text-label">Chargement…</p>}
          {!isPending && !data && <p className="m-0 text-meta text-danger">{translateError(error?.message ?? '')}</p>}
          {data && (
            <>
              <p className="m-0 mb-2 text-meta text-label">{data.total} rapport{data.total > 1 ? 's' : ''} · {data.open_count} ouvert{data.open_count > 1 ? 's' : ''}</p>
              {data.reports.length === 0 ? <p className="m-0 text-body text-label">Aucun rapport.</p> : (
                <table className="w-full border-collapse">
                  <thead>
                    <tr>{[ 'Joueur', 'Date', 'Page', 'Description', 'Version', 'État' ].map(head => <th key={head} className={cellClass}>{head}</th>)}</tr>
                  </thead>
                  <tbody>
                    {data.reports.map(report => (
                      <tr
                        key={report.id}
                        onClick={() => onNavigate({ status, page, report: report.id })}
                        aria-current={search.report === report.id ? 'true' : undefined}
                        className={classNames('cursor-pointer hover:bg-chrome/60', search.report === report.id && 'bg-chrome')}
                      >
                        <td className={cellClass}>{report.player?.name ?? '—'}</td>
                        <td className={cellClass}>{formatDate(report.created_at)}</td>
                        <td className={classNames(cellClass, 'max-w-[14rem] break-all')}>{report.page ?? '—'}</td>
                        <td className={cellClass}>
                          <button type="button" className="cursor-pointer text-left text-amber hover:underline" onClick={() => onNavigate({ status, page, report: report.id })}>
                            {report.first_line}
                          </button>
                        </td>
                        <td className={classNames(cellClass, 'font-mono')}>{report.build_id ? report.build_id.slice(0, 10) : '—'}</td>
                        <td className={cellClass}>{statusLabel(report)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {lastPage > 1 && (
                <nav className="mt-2 flex items-center gap-2" aria-label="Pages">
                  <Button variant="ghost" disabled={page <= 1} onClick={() => onNavigate({ status, page: page - 1, report: search.report })}>Précédent</Button>
                  <span className="text-meta text-label">Page {page} / {lastPage}</span>
                  <Button variant="ghost" disabled={page >= lastPage} onClick={() => onNavigate({ status, page: page + 1, report: search.report })}>Suivant</Button>
                </nav>
              )}
            </>
          )}
        </div>
        <div className="admin-surface-panel min-h-0 overflow-auto rounded-sm p-3">
          {search.report ? <Detail reportId={search.report} /> : <p className="m-0 text-meta text-label">Choisissez un rapport.</p>}
        </div>
      </div>
    </section>
  )
}
