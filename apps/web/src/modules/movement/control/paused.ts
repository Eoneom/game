import { formatDuration } from '#helpers/duration'

const pad = (value: number): string => String(value).padStart(2, '0')

/**
 * While the troops wait on their anchor cell (slice 068 §2.3): « Regroupement : 0:42 » after a redirection (the leg
 * starts on the cell entered), « Retardé jusqu'à 14:20 » after a field battle.
 */
export const pausedLine = (
  movement: { paused_until: number | null, leg_start_index: number },
  now: number
): string => {
  if (movement.paused_until === null) return ''
  if (movement.leg_start_index > 0) {
    const until = new Date(movement.paused_until)
    return `Retardé jusqu'à ${pad(until.getHours())}:${pad(until.getMinutes())}`
  }
  return `Regroupement : ${formatDuration(Math.max(0, Math.ceil((movement.paused_until - now) / 1000)), 'precise')}`
}
