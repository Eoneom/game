import React, { useEffect, useRef } from 'react'
import classNames from 'classnames'
import { Link } from '@tanstack/react-router'
import type { ExpeditionEventView, Stance } from '@eoneom/api-client'

import { useNow } from '#hook/now'
import { translateError } from '#helpers/error-translations'
import { EntityThumb } from '#ui/entity-thumb'
import { useDialogFocus } from '#ui/dialog-focus'
import { TroopTranslations } from '#troop/translations'
import { useGetReport } from '#communication/report/hooks'
import { ExpeditionOutcome } from '#communication/report/expedition-details'
import { siteArtSrc } from '#expedition/art'
import { useChooseExpeditionChoice, useExpeditionEvent } from '#expedition/hooks'
import { STANCE_LABELS, dangerLabel, timeoutLine } from '#expedition/translations'
import { CoordinatesLink } from '#ui/coordinates-link'
import { LinkifiedText } from '#ui/linkified-text'
import { formatInteger } from '#helpers/number'

/** Stance tags in the 040 tones: bold reads as danger, careful as amber, leave stays neutral. */
const STANCE_TAG_CLASS: Record<Stance, string> = {
  bold: 'border-danger/60 bg-danger-deep/40 text-danger',
  careful: 'border-amber/60 bg-chrome text-amber',
  leave: 'border-edge text-label',
}

/** « Vos troupes : 12 Éclaireurs, 4 Transporteurs (cap. 4 800) » */
export const troopsLine = (view: Pick<ExpeditionEventView, 'troops' | 'transport_capacity'>): string => {
  const units = view.troops.map(troop => `${troop.count} ${TroopTranslations[troop.code].name}`).join(', ')
  return `Vos troupes : ${units || 'aucune'} (cap. ${formatInteger(view.transport_capacity)})`
}

const Result: React.FC<{ view: ExpeditionEventView }> = ({ view }) => {
  const { data: report } = useGetReport(view.result?.report_id)
  const choice = view.choices.find(candidate => candidate.id === view.result?.choice_id)
  return (
    <div className="space-y-3 border-t border-rust/40 pt-3" aria-live="polite">
      {choice && (
        <p className="m-0 text-meta text-label">
          {choice.label} — {STANCE_LABELS[choice.stance]}{view.status === 'expired' ? ' (par défaut)' : ''}
        </p>
      )}
      {report?.expedition
        ? <ExpeditionOutcome expedition={report.expedition} carried={report.resources} />
        : <p className="m-0 text-body text-ink"><LinkifiedText text={view.result?.text ?? ''} /></p>}
      <div className="flex flex-wrap gap-3">
        <Link to="/journal" className="text-meta text-amber">Lire dans le Journal</Link>
        {view.result?.report_id && (
          <Link to="/inbox/report" search={{ report_id: view.result.report_id }} className="text-meta text-amber">Voir le rapport</Link>
        )}
      </div>
    </div>
  )
}

/**
 * Expedition dialog (slice 049): the scene drawn at the site, the troops waiting there and the 2–3 choices; then the
 * outcome. Outcomes and weights stay on the server.
 */
export const ExpeditionDialog: React.FC<{ siteEventId: string; onClose: () => void }> = ({ siteEventId, onClose }) => {
  const { data: view, error, isPending } = useExpeditionEvent(siteEventId)
  const choose = useChooseExpeditionChoice(siteEventId)
  const now = useNow()
  const dialogRef = useRef<HTMLElement>(null)
  // Escape closes (the shell leaves Escape inside a dialog alone); focus lands on the dialog and goes back on close.
  const onKeyDown = useDialogFocus(dialogRef, { onEscape: onClose })
  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  let body: React.ReactNode
  if (isPending) {
    body = <p className="m-0 text-body text-label">Chargement…</p>
  } else if (!view) {
    body = <p className="m-0 text-body text-danger">{translateError(error?.message ?? 'expedition:event-not-found')}</p>
  } else {
    const defaultChoice = view.choices.find(choice => choice.id === view.default_choice_id)
    body = (
      <div className="space-y-4">
        <div className="flex gap-4">
          <EntityThumb src={siteArtSrc(view.site.type)} alt="" size="lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="m-0 text-caption uppercase tracking-wider text-label">
              {[ view.site.name, dangerLabel(view.site.tier) ].filter(Boolean).join(' · ')} · <CoordinatesLink coordinates={view.site.coordinates} />
            </p>
            <h2 className="m-0 text-title text-amber">{view.event.title}</h2>
            <p className="m-0 text-body text-ink"><LinkifiedText text={view.event.text} /></p>
          </div>
        </div>
        <p className="m-0 text-meta text-amber-dim">{troopsLine(view)}</p>
        {view.status === 'pending' ? (
          <>
            <ul className="m-0 list-none space-y-2 p-0">
              {view.choices.map(choice => (
                <li key={choice.id}>
                  <button
                    type="button"
                    disabled={!choice.available || choose.isPending}
                    onClick={() => choose.mutate(choice.id)}
                    className="flex w-full cursor-pointer items-start gap-3 rounded-sm border border-rust/50 px-3 py-2 text-left transition hover:border-amber disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className={classNames('shrink-0 rounded-sm border px-2 py-0.5 text-caption uppercase tracking-wide', STANCE_TAG_CLASS[choice.stance])}>
                      {STANCE_LABELS[choice.stance]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body text-ink">{choice.label}</span>
                      {(choice.available ? choice.hint : choice.requirement_text) && (
                        <span className={classNames('block text-meta', choice.available ? 'text-label' : 'text-danger')}>
                          {choice.available ? choice.hint : choice.requirement_text}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="m-0 text-meta text-label">{timeoutLine(defaultChoice?.stance, view.expires_at, now)}</p>
          </>
        ) : <Result view={view} />}
      </div>
    )
  }

  return (
    <div className="flex flex-1 items-start justify-center p-4">
      <section ref={dialogRef} tabIndex={-1} onKeyDown={onKeyDown} role="dialog" aria-modal="false" aria-labelledby="expedition-dialog-title" className="surface-panel w-full max-w-2xl space-y-4 border-edge p-4">
        <header className="flex items-center justify-between gap-2">
          <h1 id="expedition-dialog-title" className="m-0 text-heading text-amber">Expédition</h1>
          <button type="button" onClick={onClose} className="cursor-pointer rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim hover:text-amber">Fermer</button>
        </header>
        {body}
      </section>
    </div>
  )
}
