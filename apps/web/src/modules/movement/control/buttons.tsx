import React from 'react'
import { Link } from '@tanstack/react-router'

import { ConfirmButton } from '#ui/confirm-button'
import { LocationDirectory } from '#movement/location-label'
import { movementSendPath, redirectSearch, useActingOrigin } from '#movement/navigation'
import { useHaltMovement } from '#movement/control/hooks'
import { ControlledMovement, controlReasonLabel, haltConsequences } from '#movement/control/format'

const AnyLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, unknown>
  className?: string
  onClick?: (event: React.MouseEvent) => void
  children: React.ReactNode
}>

const linkClass = 'inline-block cursor-pointer rounded-sm border border-rust/50 px-2 py-1 text-caption uppercase tracking-wide text-amber-dim hover:border-rust hover:text-amber'

interface Props {
  movement: ControlledMovement
  directory?: LocationDirectory
  /** Compact buttons in table rows. */
  compact?: boolean
  /** Opening the wizard from a menu closes it first. */
  onNavigate?: () => void
}

/**
 * « Halte » (a 067 `ConfirmButton` with its consequences) and « Modifier » (the wizard in redirection mode) of an own
 * movement (slice 068 §15); the reason in words when neither is allowed.
 */
export const MovementControlButtons: React.FC<Props> = ({ movement, directory, compact = false, onNavigate }) => {
  const halt = useHaltMovement()
  const origin = useActingOrigin()
  const { can_halt, can_redirect } = movement.controls
  if (!can_halt && !can_redirect) {
    const reason = controlReasonLabel(movement.controls)
    return reason
      ? <span className="text-caption text-label" title="Ni halte ni modification possible">{reason}</span>
      : null
  }
  const consequences = haltConsequences(movement, directory)
  const buttonClassName = compact ? 'px-2 py-1' : undefined
  return (
    <span
      className="inline-flex flex-wrap items-start gap-1"
      onClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}
    >
      {can_halt && (
        <ConfirmButton
          disabled={halt.isPending}
          buttonClassName={buttonClassName}
          consequence={consequences.map(line => <span key={line} className="block">{line}</span>)}
          onConfirm={() => halt.mutate({ movement_id: movement.id })}
        >
          Halte
        </ConfirmButton>
      )}
      {can_redirect && origin && (
        <AnyLink
          to={movementSendPath(origin)}
          search={redirectSearch(movement.id)}
          className={linkClass}
          onClick={() => onNavigate?.()}
        >
          Modifier
        </AnyLink>
      )}
    </span>
  )
}
