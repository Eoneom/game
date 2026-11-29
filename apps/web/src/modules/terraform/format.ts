import type {
  OutpostTerraformType,
  TerraformCost,
  TerraformResource,
  TerraformTier,
  TerraformTrack,
  TerraformWorkStatus,
} from '@eoneom/api-client'

const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
const transformDecimals = (value: number): string => integer.format(value)

/** Slice 060 §2: one track per resource of the city. */
export const TerraformTrackLabels: Record<TerraformTrack, { name: string, flavour: string }> = {
  soil: {
    name: 'Régénération des sols',
    flavour: 'Compost, mycélium et filets d’ombrage ramènent la terre morte à la vie.',
  },
  aquifer: {
    name: 'Recharge de la nappe',
    flavour: 'Bassins d’infiltration et vieux puits remplissent la nappe phréatique.',
  },
  deep_salvage: {
    name: 'Fouilles profondes',
    flavour: 'Des puits creusés dans les couches enfouies de l’ancienne ville.',
  },
  mirrors: {
    name: 'Champs de miroirs',
    flavour: 'Panneaux récupérés et miroirs disposés autour de la ville.',
  },
}

export const TerraformCityTierLabels: Record<TerraformTier, string> = {
  small: 'Petit chantier',
  standard: 'Chantier',
  large: 'Grand chantier',
}

export const TerraformOutpostTierLabels: Record<TerraformTier, string> = {
  small: 'Petit aménagement',
  standard: 'Aménagement',
  large: 'Grand aménagement',
}

/** Slice 060 §3: what outposts gather. */
export const OutpostTerraformTypeLabels: Record<OutpostTerraformType, string> = {
  mycelium_beds: 'Lits de mycélium',
  deep_drill: 'Foreuse profonde',
}

export const TerraformResourceLabels: Record<TerraformResource, string> = {
  plastic: 'Plastique',
  mushroom: 'Champignon',
  water: 'Eau',
  solar: 'Solaire',
}

export const TerraformWorkStatusLabels: Record<TerraformWorkStatus, string> = {
  convoy: 'Convoi en route',
  working: 'Travaux en cours',
  paused: 'Travaux en pause',
}

const decimal = (value: number, digits: number): string => value.toFixed(digits).replace('.', ',')

/** « ×0,57 » */
export const formatTerraformCoefficient = (value: number): string => `×${decimal(value, 2)}`

/** « +0,2 », « +0,05 »: a bonus with its trailing zeros dropped. */
export const formatTerraformBonus = (value: number): string => {
  const rounded = Math.round(value * 100) / 100
  return `+${String(rounded).replace('.', ',')}`
}

/** « Champignon ×0,57 → ×0,67 » */
export const formatTerraformEffect = ({
  resource,
  effective,
  gain,
}: {
  resource: TerraformResource
  effective: number
  gain: number
}): string => `${TerraformResourceLabels[resource]} ${formatTerraformCoefficient(effective)} → ${formatTerraformCoefficient(effective + gain)}`

/** « 30 000 plastique · 30 000 champignon · 15 000 plasma » (+ « eau » on the aquifer track). */
export const formatTerraformCost = (cost: TerraformCost): string => [
  `${transformDecimals(cost.plastic)} plastique`,
  `${transformDecimals(cost.mushroom)} champignon`,
  `${transformDecimals(cost.plasma)} plasma`,
  ...(cost.water > 0 ? [ `${transformDecimals(cost.water)} eau` ] : []),
].join(' · ')

/** Whether a stock covers a cost. */
export const canAfford = (stock: Partial<TerraformCost> | undefined, cost: TerraformCost): boolean =>
  stock !== undefined
  && (stock.plastic ?? 0) >= cost.plastic
  && (stock.mushroom ?? 0) >= cost.mushroom
  && (stock.plasma ?? 0) >= cost.plasma
  && (stock.water ?? 0) >= cost.water

/** « 24 h », « 21 h 36 », « 45 min ». */
export const formatTerraformDuration = (ms: number): string => {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`
}

/** Bonuses of a cell: `[plastic, mushroom, solar, water]` as `GET /world/exploration` sends them. */
interface CellImprovementView {
  plastic: number
  mushroom: number
  water: number
  solar: number
}

const IMPROVEMENT_ORDER: TerraformResource[] = [ 'plastic', 'mushroom', 'water', 'solar' ]

/** « Aménagé : Champignon +0,2, Eau +0,3 », `null` when the cell was never improved (slice 060 §4). */
export const improvementLine = (improvement: CellImprovementView | undefined): string | null => {
  if (!improvement) return null
  const parts = IMPROVEMENT_ORDER
    .filter(resource => improvement[resource] > 0)
    .map(resource => `${TerraformResourceLabels[resource]} ${formatTerraformBonus(improvement[resource])}`)
  return parts.length > 0 ? `Aménagé : ${parts.join(', ')}` : null
}
