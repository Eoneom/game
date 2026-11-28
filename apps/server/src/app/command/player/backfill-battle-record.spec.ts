import { Factory } from '#adapter/factory'
import {
  BATTLE_RECORD_BACKFILL_PAGE_SIZE,
  backfillBattleRecordPage,
  backfillBattleRecords,
  ensureBattleRecordBackfill
} from '#app/command/player/backfill-battle-record'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { DataBackfillState } from '#app/port/repository/data-backfill'
import { BattleEntity } from '#core/combat/entity/battle'
import { BattleStack } from '#core/combat/type/battle-stack'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { BattleRecordDelta } from '#core/player/battle-record'
import { TroopCode } from '#core/troop/constant/code'

const CUTOFF = 1_000_000

const battleAt = ({
  id,
  finished_at,
  winner = BattleWinner.ATTACKER,
  target_kind = BattleTargetKind.CITY,
  defender_stacks = [],
  cumulative_defender_losses = [
    {
      code: TroopCode.LEGIONNAIRE,
      count: 1
    } 
  ],
}: {
  id: string
  finished_at: number
  winner?: BattleWinner
  target_kind?: BattleTargetKind
  defender_stacks?: BattleStack[]
  cumulative_defender_losses?: BattleStack[]
}): BattleEntity => BattleEntity.create({
  id,
  movement_id: `movement-${id}`,
  attacker_player_id: 'attacker',
  defender_player_id: 'host',
  cell_id: 'cell',
  target_kind,
  target_id: target_kind === BattleTargetKind.FIELD ? null : 'target',
  attacker_strategy: CombatStrategy.BALANCED,
  defender_strategy: CombatStrategy.BALANCED,
  current_round: 3,
  status: 'finished',
  winner,
  state_json: {
    attacker_stacks: [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 3
      } 
    ],
    defender_stacks,
    attacker_origin: {
      x: 0,
      y: 0
    },
    cumulative_attacker_losses: [],
    cumulative_defender_losses,
  },
  round_summaries: [],
  started_at: finished_at - 100,
  finished_at,
})

/** In-memory backfill world: battles sorted by (finished_at, id), one `data_backfill` row. */
function world({
  battles,
  loot = [],
  state = {
    key: 'battle_record',
    cutoff_at: CUTOFF,
    cursor: null,
    done_at: null
  },
}: {
  battles: BattleEntity[]
  loot?: { battle_id: string, loot: { plastic: number, mushroom: number, plasma: number, water: number } }[]
  state?: DataBackfillState | null
}) {
  const row = state ? { ...state } : null
  const applied: BattleRecordDelta[][] = []
  const sorted = [ ...battles ].sort((a, b) => (a.finished_at ?? 0) - (b.finished_at ?? 0) || a.id.localeCompare(b.id))
  const listFinishedBefore = vi.fn(async ({
    before,
    after_battle_id,
    limit,
  }: { before: number, after_battle_id: string | null, limit: number }) => {
    const eligible = sorted.filter(battle => (battle.finished_at ?? Infinity) < before)
    const start = after_battle_id ? eligible.findIndex(battle => battle.id === after_battle_id) + 1 : 0
    return eligible.slice(start, start + limit)
  })
  const repositories = {
    data_backfill: {
      get: vi.fn(async () => row ? { ...row } : null),
      getForUpdate: vi.fn(async () => row ? { ...row } : null),
      saveCursor: vi.fn(async ({ cursor }: { cursor: string }) => {
        if (row) row.cursor = cursor
      }),
      finish: vi.fn(async ({ done_at }: { done_at: number }) => {
        if (row) row.done_at = done_at
      }),
    },
    battle: { listFinishedBefore },
    report: { listAttackerLootByBattleIds: vi.fn(async (ids: string[]) => loot.filter(entry => ids.includes(entry.battle_id))) },
    player_battle_record: {
      applyDeltas: vi.fn(async (deltas: BattleRecordDelta[]) => {
        applied.push(deltas)
      }),
      findByPlayerId: vi.fn(async () => null),
    },
  }
  vi.spyOn(Factory, 'getRepository').mockReturnValue(repositories as unknown as Repository)
  return {
    row,
    applied,
    repositories,
  }
}

describe('battle record backfill (slice 054)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads pages of 500 and resumes from the cursor until a short page sets done_at', async () => {
    const battles = Array.from({ length: BATTLE_RECORD_BACKFILL_PAGE_SIZE + 2 }, (_, index) => battleAt({
      id: `b${String(index).padStart(4, '0')}`,
      finished_at: 1000 + index,
    }))
    const {
      row, applied, repositories 
    } = world({ battles })

    expect(await backfillBattleRecordPage()).toBe(false)
    expect(row?.cursor).toBe(`b${String(BATTLE_RECORD_BACKFILL_PAGE_SIZE - 1).padStart(4, '0')}`)
    expect(row?.done_at).toBeNull()
    expect(repositories.battle.listFinishedBefore).toHaveBeenLastCalledWith({
      before: CUTOFF,
      after_battle_id: null,
      limit: BATTLE_RECORD_BACKFILL_PAGE_SIZE
    })

    // A restart resumes after the saved cursor.
    expect(await backfillBattleRecordPage()).toBe(true)
    expect(repositories.battle.listFinishedBefore).toHaveBeenLastCalledWith({
      before: CUTOFF,
      after_battle_id: 'b0499',
      limit: BATTLE_RECORD_BACKFILL_PAGE_SIZE
    })
    expect(row?.cursor).toBe('b0501')
    expect(row?.done_at).not.toBeNull()

    // Deltas are folded per player within a page: one upsert per participant.
    expect(applied).toHaveLength(2)
    expect(applied[0]).toHaveLength(2)
    expect(applied[0][0]).toMatchObject({
      player_id: 'attacker',
      attacks_won: BATTLE_RECORD_BACKFILL_PAGE_SIZE,
      cities_captured: BATTLE_RECORD_BACKFILL_PAGE_SIZE
    })
    expect(applied[1][0]).toMatchObject({
      player_id: 'attacker',
      attacks_won: 2
    })
  })

  it('only counts battles finished before the cutoff (later ones went through the live path)', async () => {
    const { applied } = world({
      battles: [
        battleAt({
          id: 'old',
          finished_at: CUTOFF - 1
        }),
        battleAt({
          id: 'live',
          finished_at: CUTOFF
        }),
      ],
    })

    await backfillBattleRecords()

    expect(applied).toHaveLength(1)
    expect(applied[0][0]).toMatchObject({
      attacks_won: 1,
      biggest_battle_id: 'old'
    })
  })

  it('does nothing once done_at is set, so a battle is never counted twice', async () => {
    const { repositories } = world({
      battles: [
        battleAt({
          id: 'old',
          finished_at: 10
        }) 
      ],
      state: {
        key: 'battle_record',
        cutoff_at: CUTOFF,
        cursor: 'old',
        done_at: 500
      },
    })

    expect(await backfillBattleRecordPage()).toBe(true)
    expect(repositories.battle.listFinishedBefore).not.toHaveBeenCalled()
    expect(repositories.player_battle_record.applyDeltas).not.toHaveBeenCalled()
  })

  it('finishes at once without battles', async () => {
    const {
      row, repositories 
    } = world({ battles: [] })

    await backfillBattleRecords()

    expect(repositories.player_battle_record.applyDeltas).not.toHaveBeenCalled()
    expect(row?.done_at).not.toBeNull()
  })

  it('reads loot from a surviving attacker report and 0 when it was purged', async () => {
    const { applied } = world({
      battles: [
        battleAt({
          id: 'field',
          finished_at: 10,
          target_kind: BattleTargetKind.FIELD
        }),
        battleAt({
          id: 'purged',
          finished_at: 20,
          target_kind: BattleTargetKind.FIELD
        }),
      ],
      loot: [
        {
          battle_id: 'field',
          loot: {
            plastic: 10,
            mushroom: 20,
            plasma: 3,
            water: 1
          }
        } 
      ],
    })

    await backfillBattleRecords()

    expect(applied[0][0]).toMatchObject({
      player_id: 'attacker',
      loot_taken: 34,
      // Field wins capture no city.
      cities_captured: 0,
    })
  })

  it('recomputes attacker_wins (a « win » without combat survivors is a draw) on stacks without kind or owner', async () => {
    const battle = battleAt({
      id: 'draw-like',
      finished_at: 1,
      winner: BattleWinner.ATTACKER,
      defender_stacks: [
        {
          code: TroopCode.LEGIONNAIRE,
          count: 2
        } 
      ],
    })
    battle.state_json.attacker_stacks[0] = {
      code: TroopCode.LIGHT_TRANSPORTER,
      count: 2
    }
    const { applied: draw_applied } = world({ battles: [ battle ] })

    await backfillBattleRecords()

    expect(draw_applied[0][0]).toMatchObject({
      attacks_drawn: 1,
      cities_captured: 0
    })
    expect(draw_applied[0][1]).toMatchObject({
      player_id: 'host',
      defenses_held: 1
    })
  })

  it('schedules the job at boot only while the backfill is not done', async () => {
    const ensureBattleRecordBackfillScheduled = vi.fn().mockResolvedValue('job')
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ ensureBattleRecordBackfillScheduled } as unknown as JobQueue)

    world({ battles: [] })
    await ensureBattleRecordBackfill({ execute_at: 5 })
    expect(ensureBattleRecordBackfillScheduled).toHaveBeenCalledWith({ execute_at: 5 })

    ensureBattleRecordBackfillScheduled.mockClear()
    world({
      battles: [],
      state: {
        key: 'battle_record',
        cutoff_at: CUTOFF,
        cursor: null,
        done_at: 1
      }
    })
    await ensureBattleRecordBackfill({ execute_at: 5 })
    expect(ensureBattleRecordBackfillScheduled).not.toHaveBeenCalled()
  })
})
