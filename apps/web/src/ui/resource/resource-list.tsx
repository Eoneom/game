import React from 'react'
import classNames from 'classnames'

import { AmountFormat, resourceEntries } from '#ui/resource/format'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceAmounts, ResourceKey } from '#ui/resource/resources'

interface Props {
  amounts: ResourceAmounts
  format?: AmountFormat
  /** Stock per resource: short amounts say what is missing. */
  available?: ResourceAmounts
  /** Show the zero amounts of the given keys too (spy stock, wreckage). */
  zeros?: boolean
  /** Shown when nothing is left: « — » by default, `null` for nothing. */
  empty?: React.ReactNode
  sign?: '+' | '−'
  className?: string
}

/** The amounts of an object as `ResourceAmount`s, in table order, separated by a gap (slice 067 §2.2). */
export const ResourceList: React.FC<Props> = ({ amounts, format, available, zeros, empty = '—', sign, className }) => {
  const entries = resourceEntries(amounts, zeros)
  if (!entries.length) return empty === null ? null : <span className={classNames('text-label', className)}>{empty}</span>
  return (
    <span className={classNames('resource-list inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 align-middle', className)}>
      {entries.map(([ resource, amount ], index) => (
        <React.Fragment key={resource}>
          {/* A separator only screen readers and copied text get: « 420 plastique, 80 eau pure ». */}
          {index > 0 ? <><span className="sr-only">,</span>{' '}</> : null}
          <ResourceAmount
            resource={resource as ResourceKey}
            amount={amount}
            format={format}
            available={available?.[resource]}
            sign={sign}
          />
        </React.Fragment>
      ))}
    </span>
  )
}
