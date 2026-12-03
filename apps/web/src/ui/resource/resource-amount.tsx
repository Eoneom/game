import React from 'react'
import classNames from 'classnames'

import { AmountFormat, amountTitle, formatAmount } from '#ui/resource/format'
import { ResourceIcon, ResourceKey, amountName } from '#ui/resource/resources'

interface Props {
  resource: ResourceKey
  amount: number
  /** `full` « 12 480 » (default) or `compact` « 12.48k » with the exact value in the tooltip. */
  format?: AmountFormat
  /** Stock to compare with: a larger amount is short (danger colour, « manque N »). */
  available?: number
  /** `+` for a gain, `−` for a loss. */
  sign?: '+' | '−'
  className?: string
}

/**
 * A resource amount (slice 067 §2.2): icon (`aria-hidden`), amount and the resource name for screen readers, so the
 * text reads « 420 plastique ». Short amounts say how much is missing.
 */
export const ResourceAmount: React.FC<Props> = ({ resource, amount, format = 'full', available, sign, className }) => {
  const missing = available !== undefined && amount > available ? amount - available : 0
  const short = missing > 0
  return (
    <span
      className={classNames('resource-amount inline-flex items-center gap-1 whitespace-nowrap tabular-nums', short && 'text-danger', className)}
      data-resource={resource}
      data-short={short || undefined}
      title={format === 'compact' || short ? amountTitle(resource, amount, missing) : undefined}
    >
      <span className={classNames('inline-flex shrink-0 [&_svg]:h-[1.15em] [&_svg]:w-[1.15em]', short ? 'text-danger' : 'text-label')}>
        <ResourceIcon resource={resource} />
      </span>
      {/* Not by red alone (accessibility pass): dotted underline and the missing amount in words. */}
      <span className={short ? 'underline decoration-dotted decoration-2 underline-offset-4' : undefined}>
        {sign}{formatAmount(amount, format)}
      </span>
      {/* Spaces as text nodes between the items: kept in copied text and accessible names, not drawn in the flex row. */}
      {' '}<span className="sr-only">{amountName(resource)}</span>
      {short && format === 'full' ? <>{' '}<span className="text-meta">manque {formatAmount(missing)}</span></> : null}
      {short && format === 'compact' ? <>{' '}<span className="sr-only">(manque {formatAmount(missing)})</span></> : null}
    </span>
  )
}
