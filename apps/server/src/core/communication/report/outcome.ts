/**
 * How a battle or a spy mission ended for the reader (slice 075 §2). Relative imports only: the web reads it through
 * `@server-core/...` (the list's outcome word, the detail's Headline, the battle radio).
 */
export type ReportOutcome = 'victory' | 'defeat' | 'draw' | 'success' | 'failure' | 'cancelled'

type BattleSide = 'attacker' | 'defender'

/** A `reinforcement` perspective fought on the defender side (033). */
export const battleOutcome = ({
  perspective,
  winner,
}: {
  perspective: BattleSide | 'reinforcement'
  winner: BattleSide | 'draw'
}): 'victory' | 'defeat' | 'draw' => {
  if (winner === 'draw') return 'draw'
  const side: BattleSide = perspective === 'reinforcement' ? 'defender' : perspective
  return winner === side ? 'victory' : 'defeat'
}

/** A mission without a roll (the target vanished) is cancelled, whatever its success flag. */
export const spyOutcome = ({
  success,
  aborted,
}: {
  success: boolean
  aborted: boolean
}): 'success' | 'failure' | 'cancelled' => {
  if (aborted) return 'cancelled'
  return success ? 'success' : 'failure'
}
