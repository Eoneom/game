/** Narrow non-breaking space: the French group separator, also put before a compact unit (« 12,4 k »). */
const NARROW_NBSP = '\u202f'

const integerFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
const decimalFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

const COMPACT_STEPS = [
  { threshold: 1_000_000_000, unit: 'Md' },
  { threshold: 1_000_000, unit: 'M' },
  { threshold: 1_000, unit: 'k' },
] as const

/** « 12 480 »: French groups, floored (slice 067 §3.3). */
export const formatInteger = (value: number): string => integerFormat.format(Math.floor(value))

/**
 * « 12,4 k », « 150 k », « 1,2 M », « 3 Md »; below a thousand the integer (« 950 »). French decimal comma, narrow
 * non-breaking space before the unit, one decimal under 100 units and none above, always floored so a stock is never
 * overstated (slice 067 §3.3). Show the exact value (`formatInteger`) in a `title` next to it.
 */
export const formatCompact = (value: number): string => {
  if (value < 0) return `−${formatCompact(-value)}`
  for (const { threshold, unit } of COMPACT_STEPS) {
    if (value >= threshold) {
      const floored = value < threshold * 100 ? Math.floor((value * 10) / threshold) / 10 : Math.floor(value / threshold)
      return `${decimalFormat.format(floored)}${NARROW_NBSP}${unit}`
    }
  }
  return formatInteger(value)
}

/** « ~12,4 k/h »: an hourly production from its per-second rate. */
export const formatHourlyEarnings = (perSecond: number): string => `~${formatCompact(Math.round(perSecond * 3600))}/h`

/** « 12 480/h »: the exact hourly production, for the `title` next to `formatHourlyEarnings`. */
export const formatExactHourly = (perSecond: number): string => `${formatInteger(Math.round(perSecond * 3600))}/h`
