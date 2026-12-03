import { transformDecimals } from '#helpers/transform'
import { RESOURCE_KEYS, ResourceAmounts, ResourceKey, amountName, resourceLabel } from '#ui/resource/resources'

export type AmountFormat = 'full' | 'compact'

/** « 12 480 » (full) or the compact « 12.48k » of the HUD (part 2 of slice 067 turns it French). */
export const formatAmount = (amount: number, format: AmountFormat = 'full'): string =>
  format === 'compact' ? transformDecimals(amount) : Math.floor(amount).toLocaleString('fr-FR')

/** « 420 plastique », « 30 eau pure »: names are invariable. */
export const formatResourceAmount = (resource: ResourceKey, amount: number, format: AmountFormat = 'full'): string =>
  `${formatAmount(amount, format)} ${amountName(resource)}`

/** « Plastique : 5 000 (manque 1 240) »: the tooltip of a compact amount. */
export const amountTitle = (resource: ResourceKey, amount: number, missing: number): string =>
  `${resourceLabel(resource)} : ${formatAmount(amount)}${missing > 0 ? ` (manque ${formatAmount(missing)})` : ''}`

/** The entries to show, in table order: the non-zero ones, or all given keys with `zeros`. */
export const resourceEntries = (amounts: ResourceAmounts, zeros = false): [ ResourceKey, number ][] =>
  RESOURCE_KEYS.flatMap(resource => {
    const amount = amounts[resource]
    if (amount === undefined) return []
    return zeros || amount !== 0 ? [ [ resource, amount ] as [ ResourceKey, number ] ] : []
  })

/**
 * Text-only contexts (`title`, `aria-label`, `<option>`, radio, validation messages): « 420 plastique, 80 eau pure »,
 * the same wording as `ResourceList` without the icons. Empty when nothing is left.
 */
export const formatResources = (amounts: ResourceAmounts, options: { format?: AmountFormat, separator?: string } = {}): string =>
  resourceEntries(amounts).map(([ resource, amount ]) => formatResourceAmount(resource, amount, options.format)).join(options.separator ?? ', ')
