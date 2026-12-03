import React from 'react'

import { IconEnergy } from '#ui/icon/energy'
import { IconMushroom } from '#ui/icon/mushroom'
import { IconPlasma } from '#ui/icon/plasma'
import { IconPlastic } from '#ui/icon/plastic'
import { IconWater } from '#ui/icon/water'

/** The game's resources, in display order (slice 067 §2.1). `energy` is a city figure, not a stock. */
export const RESOURCE_KEYS = [ 'plastic', 'mushroom', 'plasma', 'water', 'energy' ] as const
export type ResourceKey = typeof RESOURCE_KEYS[number]

/** Amounts by resource; missing keys count as zero. */
export type ResourceAmounts = Partial<Record<ResourceKey, number>>

interface ResourceEntry {
  Icon: React.FC
  /** Label: « Plastique ». */
  label: string
  /** Wording after an amount, invariable (owner decision): « 420 champignon ». */
  amountName: string
}

const RESOURCES: Record<ResourceKey, ResourceEntry> = {
  plastic: { Icon: IconPlastic, label: 'Plastique', amountName: 'plastique' },
  mushroom: { Icon: IconMushroom, label: 'Champignon', amountName: 'champignon' },
  plasma: { Icon: IconPlasma, label: 'Plasma', amountName: 'plasma' },
  water: { Icon: IconWater, label: 'Eau pure', amountName: 'eau pure' },
  energy: { Icon: IconEnergy, label: 'Énergie', amountName: 'énergie' },
}

export const resourceLabel = (resource: ResourceKey): string => RESOURCES[resource].label

export const amountName = (resource: ResourceKey): string => RESOURCES[resource].amountName

/** The resource icon, `aria-hidden` (the name is given in words next to it). */
export const ResourceIcon: React.FC<{ resource: ResourceKey }> = ({ resource }) => {
  const { Icon } = RESOURCES[resource]
  return <Icon />
}
