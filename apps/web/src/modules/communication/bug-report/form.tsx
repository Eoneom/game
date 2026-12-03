import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  BUG_REPORT_DESCRIPTION_MAX_LENGTH,
  BUG_REPORT_DESCRIPTION_MIN_LENGTH,
  type BugReportClientContext,
} from '@eoneom/api-client'

import { translateError } from '#helpers/error-translations'
import { Button } from '#ui/button'
import { useDialogFocus } from '#ui/dialog-focus'
import { radioInfo } from '#ui/radio/store'
import { collectBugReportContext } from '#communication/bug-report/context'
import { clearBugReportDraft, useBugReportDraft } from '#communication/bug-report/draft'
import { useSendBugReport } from '#communication/bug-report/hooks'
import { IconButton } from '#ui/icon-button'

export const BUG_REPORT_SENT_MESSAGE = 'Merci, rapport envoyé.'

/**
 * « Signaler un bug » (slice 063 §1): a modal over the current page, so the page being reported stays as it was. One
 * text field; the technical context is taken when the form opens and the « Voir » toggle shows exactly what is sent.
 */
export const BugReportForm: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [ description, setDescription ] = useBugReportDraft()
  const [ context ] = useState<BugReportClientContext>(() => collectBugReportContext())
  const [ showContext, setShowContext ] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  // Modal: Tab stays inside, Escape closes, focus goes back to the HUD button.
  const onDialogKeyDown = useDialogFocus(dialogRef, { onEscape: onClose, trap: true })
  const titleId = useId()
  const send = useSendBugReport({
    onSuccess: () => {
      clearBugReportDraft()
      onClose()
      radioInfo(BUG_REPORT_SENT_MESSAGE)
    },
  })

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  const length = description.trim().length
  const tooShort = length < BUG_REPORT_DESCRIPTION_MIN_LENGTH
  const canSend = !tooShort && length <= BUG_REPORT_DESCRIPTION_MAX_LENGTH && !send.isPending

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSend) return
    send.mutate({ description, context })
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 p-4 pt-20"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="surface-panel w-full max-w-xl space-y-3 border-edge p-4"
        ref={dialogRef}
        onKeyDown={onDialogKeyDown}
      >
        <header className="flex items-center justify-between gap-2">
          <h1 id={titleId} className="m-0 text-heading text-amber">Signaler un bug</h1>
          <IconButton
            label="Fermer"
            onClick={onClose}
            className="cursor-pointer rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim hover:text-amber"
          >
            ×
          </IconButton>
        </header>
        <form className="space-y-3" onSubmit={submit}>
          <label className="block space-y-1">
            <span className="block text-meta text-amber">Que s&apos;est-il passé ?</span>
            <textarea
              ref={textareaRef}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={BUG_REPORT_DESCRIPTION_MAX_LENGTH}
              rows={6}
              required
              placeholder="Ce que vous faisiez, ce que vous attendiez, ce qui s'est passé"
              className="block w-full resize-y rounded-sm border border-edge bg-chrome p-2 text-body text-ink placeholder:text-label focus:border-amber"
            />
            <span className="flex justify-between text-caption text-label">
              <span>{tooShort ? `${BUG_REPORT_DESCRIPTION_MIN_LENGTH} caractères au moins` : ' '}</span>
              <span>{description.length} / {BUG_REPORT_DESCRIPTION_MAX_LENGTH}</span>
            </span>
          </label>
          <div className="space-y-2">
            <p className="m-0 flex flex-wrap items-center gap-2 text-meta text-amber-dim">
              <span>Page, version du jeu, navigateur et erreurs récentes sont joints.</span>
              <button
                type="button"
                aria-expanded={showContext}
                onClick={() => setShowContext(value => !value)}
                className="cursor-pointer text-meta text-amber underline hover:text-ink"
              >
                {showContext ? 'Masquer' : 'Voir'}
              </button>
            </p>
            {showContext && (
              <pre
                aria-label="Contexte joint au rapport"
                className="admin-surface-code m-0 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-sm border border-rust/40 p-2 text-caption text-amber-dim"
              >
                {JSON.stringify(context, null, 2)}
              </pre>
            )}
          </div>
          {send.error && (
            <p role="alert" className="m-0 text-meta text-danger">{translateError(send.error.message)}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={!canSend}>{send.isPending ? 'Envoi…' : 'Envoyer'}</Button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  )
}
