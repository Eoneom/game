/**
 * Troop speed with at most three decimals: speeds carry multipliers (Propulsion tactique, faction logistics bonus,
 * slice 039), e.g. 1.05 or 0.788.
 */
export const formatSpeed = (speed: number): string => String(Math.round(speed * 1000) / 1000)

/** Day precision, short month: « 3 sept. 2026 » (join dates, slice 054). */
export const formatDay = (timestamp: number): string =>
  new Date(timestamp).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Day and short month without the year: « 2 sept. » (achievement tier history, slice 054). */
export const formatDayMonth = (timestamp: number): string =>
  new Date(timestamp).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
