import { Coordinates } from '@eoneom/api-client'

export const formatDurationMmSs = (totalSeconds: number): string => {
  const s = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export const formatTime = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600)
  const secondsWithoutHours = seconds % 3600
  const minutes = Math.floor(secondsWithoutHours / 60)
  const remainingSeconds = secondsWithoutHours % 60

  if (hours) {
    return `${hours}h ${minutes}min ${remainingSeconds}s`
  }

  if (minutes) {
    return `${minutes}min ${remainingSeconds}s`
  }

  return `${remainingSeconds}s`
}

export const transformApproximateTimeUntilSeconds = (seconds: number): string => {
  return `~${formatTime(Math.ceil(seconds))}`
}

/**
 * Troop speed with at most three decimals: speeds carry multipliers (Propulsion tactique, faction logistics bonus,
 * slice 039), e.g. 1.05 or 0.788.
 */
export const formatSpeed = (speed: number): string => String(Math.round(speed * 1000) / 1000)

export const formatCoordinates = (coordinates: Coordinates): string => {
  return `${coordinates.x}.${coordinates.y}`
}

export const formatDate = (timestamp: number): string => {
  const d = new Date(timestamp)
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`
}

/** Day precision, short month: « 3 sept. 2026 » (join dates, slice 054). */
export const formatDay = (timestamp: number): string =>
  new Date(timestamp).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Day and short month without the year: « 2 sept. » (achievement tier history, slice 054). */
export const formatDayMonth = (timestamp: number): string =>
  new Date(timestamp).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

export const transformHourlyEarnings = (value: number): string => {
  return `~${transformDecimals(Math.round(value * 3600))}/h`
}

/** Compact number: 12480 → "12.48k". Zero is "0" (slice 041); a missing value is "". */
export const transformDecimals = (value?: number): string => {
  if (value === undefined || Number.isNaN(value)) {
    return ''
  }
  if (value === 0) {
    return '0'
  }

  const steps = [
    { threshold: 1000000000, unit: 'T' },
    { threshold: 1000000, unit: 'M' },
    { threshold: 1000, unit: 'k' }
  ]

  for(const step of steps) {
    if (value >= step.threshold) {
      return `${floorValue(value / step.threshold)}${step.unit}`
    }
  }

  return `${value}`
}

/** Coarser compact number for capacities (HUD): 5000 → "5k", 12500 → "12.5k", 150000 → "150k", 800 → "800". */
export const formatCompactAmount = (value: number): string => {
  const steps = [
    { threshold: 1000000000, unit: 'T' },
    { threshold: 1000000, unit: 'M' },
    { threshold: 1000, unit: 'k' }
  ]
  for (const step of steps) {
    if (value >= step.threshold) {
      const scaled = value / step.threshold
      return `${floorValue(scaled, scaled < 100 ? 1 : 0)}${step.unit}`
    }
  }
  return `${Math.floor(value)}`
}

const floorValue = (value: number, decimals = 2): number => {
  const factor = Math.pow(10, decimals)
  return Math.floor(value*factor)/factor
}

/** Short duration for cards and badges (slice 043): « 2 h 05 », « 14 min », « 40 s ». */
export const formatCompactDuration = (totalSeconds: number): string => {
  const s = Math.max(0, Math.ceil(totalSeconds))
  const hours = Math.floor(s / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  if (hours > 0) {
    return `${hours} h ${String(minutes).padStart(2, '0')}`
  }
  if (minutes > 0) {
    return `${minutes} min`
  }
  return `${s} s`
}
