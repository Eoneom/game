import React from 'react'
import type { Resource } from '@eoneom/api-client'

import { formatResources } from '#ui/resource/format'
import { ResourceList } from '#ui/resource/resource-list'

/** Cargo with resource icons (slice 045, shared list since 067); « — » when the movement carries nothing. */
export const CargoIcons: React.FC<{ resources: Resource }> = ({ resources }) => (
  <span title={formatResources(resources) || undefined}>
    <ResourceList amounts={resources} />
  </span>
)
