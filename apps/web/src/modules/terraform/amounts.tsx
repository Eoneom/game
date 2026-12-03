import React from 'react'
import type { TerraformCost, TerraformResource } from '@eoneom/api-client'

import { formatTerraformCoefficient } from '#terraform/format'
import { ResourceLabel } from '#ui/resource/resource-label'
import { ResourceList } from '#ui/resource/resource-list'

/** The resource of a coefficient with its icon; « Solaire » is no resource and keeps its word (slice 067). */
export const TerraformResourceLabel: React.FC<{ resource: TerraformResource, children?: React.ReactNode }> = ({ resource, children }) => (
  resource === 'solar'
    ? <span>Solaire{children !== undefined ? <> {children}</> : null}</span>
    : <ResourceLabel resource={resource}>{children}</ResourceLabel>
)

/** « [icon] Champignon ×0,57 → ×0,67 ». */
export const TerraformEffect: React.FC<{ resource: TerraformResource, effective: number, gain: number }> = ({ resource, effective, gain }) => (
  <TerraformResourceLabel resource={resource}>
    {formatTerraformCoefficient(effective)} → {formatTerraformCoefficient(effective + gain)}
  </TerraformResourceLabel>
)

/** The cost of a tier with its icons, short amounts against the stock saying what is missing (slice 067 §2.3). */
export const TerraformCostList: React.FC<{ cost: TerraformCost, stock?: Partial<TerraformCost> }> = ({ cost, stock }) => (
  <ResourceList amounts={cost} available={stock} empty={null} />
)
