import React from 'react'
import classNames from 'classnames'

import { ResourceIcon, ResourceKey, resourceLabel } from '#ui/resource/resources'

/** Icon + label, for coefficients, field labels and column headers (slice 067 §2.2): « [icon] Plastique ×1,42 ». */
export const ResourceLabel: React.FC<{ resource: ResourceKey, children?: React.ReactNode, className?: string }> = ({ resource, children, className }) => (
  <span className={classNames('resource-label inline-flex items-center gap-1', className)}>
    <span className="inline-flex shrink-0 text-label [&_svg]:h-[1.15em] [&_svg]:w-[1.15em]">
      <ResourceIcon resource={resource} />
    </span>
    {resourceLabel(resource)}
    {children !== undefined ? <> {children}</> : null}
  </span>
)
