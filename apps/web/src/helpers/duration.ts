type DurationStyle = 'compact' | 'precise' | 'clock'

const DAY = 86_400
const HOUR = 3_600
const MINUTE = 60

const pad = (value: number): string => String(value).padStart(2, '0')

/**
 * The one duration format (slice 067 §3.4), from seconds (rounded up, never below 0):
 *
 * - `compact` (cards, badges, costs): « 2 j 04 h », « 2 h 05 », « 14 min », « 40 s »;
 * - `precise` (live countdowns in details): « 2 j 04 h 12 min », « 1 h 02 min 03 s », « 2 min 03 s », « 40 s »;
 * - `clock` (map tokens): « 2 j 04:12 », « 1:02:09 », « 12:04 ».
 *
 * Days from 24 h in every style, never months (« 45 j 03 h »).
 */
export const formatDuration = (seconds: number, style: DurationStyle = 'compact'): string => {
  const total = Math.max(0, Math.ceil(seconds))
  const days = Math.floor(total / DAY)
  const hours = Math.floor((total % DAY) / HOUR)
  const minutes = Math.floor((total % HOUR) / MINUTE)
  const rest = total % MINUTE

  switch (style) {
    case 'clock':
      if (days > 0) return `${days} j ${pad(hours)}:${pad(minutes)}`
      if (hours > 0) return `${hours}:${pad(minutes)}:${pad(rest)}`
      return `${pad(minutes)}:${pad(rest)}`
    case 'precise':
      if (days > 0) return `${days} j ${pad(hours)} h ${pad(minutes)} min`
      if (hours > 0) return `${hours} h ${pad(minutes)} min ${pad(rest)} s`
      if (minutes > 0) return `${minutes} min ${pad(rest)} s`
      return `${rest} s`
    case 'compact':
      if (days > 0) return `${days} j ${pad(hours)} h`
      if (hours > 0) return `${hours} h ${pad(minutes)}`
      if (minutes > 0) return `${minutes} min`
      return `${rest} s`
  }
}
