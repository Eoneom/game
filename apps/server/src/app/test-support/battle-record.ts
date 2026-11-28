import { vi } from 'vitest'
import { BattleRecordDelta } from '#core/player/battle-record'

/** In-memory `player_battle_record` for command tests (slice 054): every applied delta, in order. */
export function testBattleRecordRepository() {
  const applied: BattleRecordDelta[] = []
  const player_battle_record = {
    applyDeltas: vi.fn(async (deltas: BattleRecordDelta[]) => {
      applied.push(...deltas)
    }),
    findByPlayerId: vi.fn(async () => null),
  }
  return {
    applied,
    repositories: { player_battle_record },
  }
}
