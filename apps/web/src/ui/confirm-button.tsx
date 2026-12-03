import React, { useEffect, useId, useRef, useState } from 'react'
import classNames from 'classnames'

import { Button } from '#ui/button'

/** How long the « Confirmer ? » step waits before going back to the first button. */
export const CONFIRM_TIMEOUT_MS = 5000

interface Props {
  onConfirm: () => void
  /** Label of the first step (« Exclure », « Annuler »…). */
  children: React.ReactNode
  /** Line under the confirmation step: what is lost (« Vous récupérez 50 % du coût. »). */
  consequence?: React.ReactNode
  variant?: 'primary' | 'danger' | 'ghost'
  disabled?: boolean
  /** Wrapper classes. */
  className?: string
  /** Extra classes of the buttons (compact padding in rows). */
  buttonClassName?: string
}

/**
 * Destructive action in two steps, in place (slice 067 §3.1): the first click turns the button into « Confirmer ? »
 * with « Non » next to it for 5 s, and the optional consequence line under them. No native dialog; Escape or « Non »
 * goes back, focus follows each step.
 */
export const ConfirmButton: React.FC<Props> = ({ onConfirm, children, consequence, variant = 'ghost', disabled, className, buttonClassName }) => {
  const [ armed, setArmed ] = useState(false)
  const consequenceId = useId()
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const returnFocus = useRef(false)

  const disarm = () => {
    // Back to the first step: focus goes back to it only when it was inside the confirmation.
    returnFocus.current = Boolean(rootRef.current?.contains(document.activeElement))
    setArmed(false)
  }

  useEffect(() => {
    if (!armed) return
    rootRef.current?.querySelector<HTMLButtonElement>('button[data-confirm]')?.focus()
    const timer = setTimeout(disarm, CONFIRM_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [ armed ])

  useEffect(() => {
    if (armed || !returnFocus.current) return
    returnFocus.current = false
    rootRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [ armed ])

  if (!armed) {
    return (
      <span ref={rootRef} className={classNames('confirm-button inline-flex', className)}>
        <Button variant={variant} disabled={disabled} className={buttonClassName} onClick={() => setArmed(true)}>{children}</Button>
      </span>
    )
  }

  return (
    <span
      ref={rootRef}
      role="group"
      className={classNames('confirm-button inline-flex flex-col items-start gap-1', className)}
      onKeyDown={event => {
        if (event.key !== 'Escape') return
        // The shell closes panels on Escape unless a control already handled it.
        event.preventDefault()
        event.stopPropagation()
        disarm()
      }}
    >
      <span className="inline-flex flex-wrap items-center gap-2">
        <ConfirmStepButton
          disabled={disabled}
          className={buttonClassName}
          describedBy={consequence ? consequenceId : undefined}
          onClick={() => {
            setArmed(false)
            onConfirm()
          }}
        />
        <Button variant="ghost" className={buttonClassName} onClick={disarm}>Non</Button>
      </span>
      {consequence ? <span id={consequenceId} className="text-meta text-amber-dim">{consequence}</span> : null}
    </span>
  )
}

/** The danger « Confirmer ? » button; a plain element so it can carry `aria-describedby` and the focus marker. */
const ConfirmStepButton: React.FC<{ disabled?: boolean, className?: string, describedBy?: string, onClick: () => void }> = ({ disabled, className, describedBy, onClick }) => (
  <button
    type="button"
    data-confirm
    disabled={disabled}
    aria-describedby={describedBy}
    onClick={onClick}
    className={classNames(
      'cursor-pointer rounded-sm border border-danger bg-danger-deep/50 px-3 py-2 text-meta font-semibold uppercase tracking-wide text-amber transition hover:bg-danger-deep/70 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40',
      className
    )}
  >
    Confirmer ?
  </button>
)
