import { Factory } from '#adapter/factory'
import { PlayerProfileQuery } from '#query/player/profile'
import { PlayerAchievementPort } from '#app/port/player-achievement'
import { Repository } from '#app/port/repository/generic'
import { AllianceRole } from '#core/alliance/constant/role'
import { AllianceEntity } from '#core/alliance/entity'
import { BattleEntity } from '#core/combat/entity/battle'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { FactionCode } from '#core/faction/constant/code'
import {
  BattleRecordCounts,
  EMPTY_BATTLE_RECORD
} from '#core/player/battle-record'
import { PlayerEntity } from '#core/player/entity'
import { PlayerError } from '#core/player/error'
import { RankingEntry } from '#core/ranking/type'
import { RankingCategory } from '#core/ranking/value/category'
import { RankingKind } from '#core/ranking/value/kind'
import { TroopCode } from '#core/troop/constant/code'

const PLAYER_ID = '11111111-1111-4111-8111-111111111111'
const VIEWER_ID = '22222222-2222-4222-8222-222222222222'
const ENEMY_ID = '33333333-3333-4333-8333-333333333333'
const JOINED_AT = 1_788_000_000_000

const entry = (category: RankingCategory, rank: number, position: number, points: number): RankingEntry => ({
  category,
  kind: RankingKind.PLAYER,
  entity_id: PLAYER_ID,
  rank,
  position,
  points,
})

const biggestBattle = ({
  attacker,
  defender,
  winner,
}: {
  attacker: string
  defender: string
  winner: BattleWinner
}) => BattleEntity.create({
  id: 'battle-big',
  movement_id: 'movement',
  attacker_player_id: attacker,
  defender_player_id: defender,
  cell_id: 'cell',
  target_kind: BattleTargetKind.OUTPOST,
  target_id: 'outpost',
  attacker_strategy: CombatStrategy.BALANCED,
  defender_strategy: CombatStrategy.BALANCED,
  current_round: 3,
  status: 'finished',
  winner,
  state_json: {
    attacker_stacks: [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 4
      } 
    ],
    defender_stacks: [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 1,
        player_id: 'ally'
      } 
    ],
    attacker_origin: {
      x: 0,
      y: 0
    },
    cumulative_attacker_losses: [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 2
      } 
    ],
    cumulative_defender_losses: [
      {
        code: TroopCode.LEGIONNAIRE,
        count: 3
      } 
    ],
  },
  round_summaries: [],
  started_at: 1_000,
  finished_at: 2_000,
})

function setup({
  system_controlled = false,
  membership = true,
  snapshot = true,
  entries = [
    entry(RankingCategory.MILITARY, 31, 31, 372),
    entry(RankingCategory.GLOBAL, 12, 60, 1284),
  ],
  record = null,
  battle = null,
  blocked = false,
}: {
  system_controlled?: boolean
  membership?: boolean
  snapshot?: boolean
  entries?: RankingEntry[]
  record?: BattleRecordCounts | null
  battle?: BattleEntity | null
  blocked?: boolean
} = {}) {
  const player = PlayerEntity.create({
    id: PLAYER_ID,
    name: 'Rivet',
    faction_code: FactionCode.THE_CONFEDERATION,
    system_controlled,
    created_at: JOINED_AT,
  })
  const enemy = PlayerEntity.create({
    id: ENEMY_ID,
    name: 'Morn',
    faction_code: FactionCode.THE_ASH_LITURGY,
    system_controlled: false,
  })
  const repository = {
    player: {
      get: vi.fn(async (id: string) => {
        if (id !== PLAYER_ID) throw new Error(PlayerError.NOT_FOUND)
        return player
      }),
      listByIds: vi.fn(async (ids: string[]) => ids.includes(ENEMY_ID) ? [ enemy ] : []),
      getTitleCode: vi.fn(async () => null),
    },
    // Slice 052 public achievements, read through the bound `PlayerAchievementPort`.
    player_achievement: { listByPlayer: vi.fn(async () => []) },
    alliance: {
      findMembership: vi.fn(async () => membership
        ? {
          alliance_id: 'alliance-1',
          player_id: PLAYER_ID,
          role: AllianceRole.MEMBRE,
          joined_at: 0
        }
        : null),
      findById: vi.fn(async () => AllianceEntity.create({
        id: 'alliance-1',
        name: 'Les Rouilleurs',
        tag: 'ABC',
        description: '',
        faction_code: FactionCode.THE_CONFEDERATION,
        created_at: 0,
      })),
      listTagsByPlayerIds: vi.fn(async () => [
        {
          player_id: ENEMY_ID,
          alliance_id: 'alliance-2',
          tag: 'XYZ'
        } 
      ]),
    },
    city: { count: vi.fn(async () => 4) },
    // Slice 065: cells of territory held.
    territory: { countByPlayer: vi.fn(async () => 37) },
    ranking: {
      findLatestSnapshot: vi.fn(async () => snapshot ? {
        id: 'snap-latest',
        computed_at: 50_000_000
      } : null),
      findSnapshotClosestTo: vi.fn(async () => ({
        id: 'snap-old',
        computed_at: 1
      })),
      listEntriesForEntities: vi.fn(async ({ snapshot_id }: { snapshot_id: string }) => snapshot_id === 'snap-latest'
        ? entries
        : [
          entry(RankingCategory.GLOBAL, 14, 14, 1000),
          entry(RankingCategory.MILITARY, 26, 26, 300),
        ]),
      countEntries: vi.fn(async () => 340),
    },
    player_battle_record: { findByPlayerId: vi.fn(async () => record) },
    battle: { getById: vi.fn(async () => battle) },
    player_block: { isBlocked: vi.fn(async () => blocked) },
  }
  vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  return repository
}

const totalCalls = (repository: ReturnType<typeof setup>): number => Object.values(repository)
  .flatMap(group => Object.values(group))
  .reduce((sum, fn) => sum + (fn as ReturnType<typeof vi.fn>).mock.calls.length, 0)

describe('PlayerProfileQuery (slice 054)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers player:not-found for an unknown or malformed id', async () => {
    setup()
    await expect(new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: ENEMY_ID
    })).rejects.toThrow(PlayerError.NOT_FOUND)
    await expect(new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: 'not-a-uuid'
    })).rejects.toThrow(PlayerError.NOT_FOUND)
  })

  it('returns identity, alliance, join date, city count and ranks from the latest snapshot', async () => {
    setup()
    const profile = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })

    expect(profile).toMatchObject({
      id: PLAYER_ID,
      name: 'Rivet',
      faction_code: FactionCode.THE_CONFEDERATION,
      system_controlled: false,
      alliance: {
        id: 'alliance-1',
        name: 'Les Rouilleurs',
        tag: 'ABC'
      },
      joined_at: JOINED_AT,
      city_count: 4,
      territory_cells: 37,
    })
    // Sorted by category; economy is absent (unranked there).
    expect(profile.ranks).toEqual({
      computed_at: 50_000_000,
      positions: [
        {
          category: RankingCategory.GLOBAL,
          rank: 12,
          ranked_count: 340,
          points: 1284,
          rank_change_24h: 2,
          page: 2
        },
        {
          category: RankingCategory.MILITARY,
          rank: 31,
          ranked_count: 340,
          points: 372,
          rank_change_24h: -5,
          page: 1
        },
      ],
    })
  })

  it('has no alliance without membership and no ranks before the first snapshot', async () => {
    setup({
      membership: false,
      snapshot: false
    })
    const profile = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    expect(profile.alliance).toBeNull()
    expect(profile.ranks).toBeNull()
  })

  it('gives zeros and no biggest battle when the record row is missing', async () => {
    setup()
    const profile = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    expect(profile.battle_record).toEqual({
      attacks_won: 0,
      attacks_lost: 0,
      attacks_drawn: 0,
      defenses_held: 0,
      defenses_lost: 0,
      units_destroyed: 0,
      units_lost: 0,
      biggest_battle: null,
    })
  })

  it('describes the biggest battle from the owner\'s side, without loot or captures', async () => {
    setup({
      record: {
        ...EMPTY_BATTLE_RECORD,
        defenses_held: 11,
        defenses_lost: 2,
        units_destroyed: 4812,
        units_lost: 2095,
        loot_taken: 99,
        cities_captured: 3,
        biggest_battle_id: 'battle-big',
        biggest_battle_value: 2_140_999,
      },
      battle: biggestBattle({
        attacker: ENEMY_ID,
        defender: PLAYER_ID,
        winner: BattleWinner.DEFENDER
      }),
    })
    const profile = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })

    expect(profile.battle_record).not.toHaveProperty('loot_taken')
    expect(profile.battle_record).not.toHaveProperty('cities_captured')
    expect(profile.battle_record.biggest_battle).toEqual({
      battle_id: 'battle-big',
      finished_at: 2_000,
      role: 'defender',
      outcome: 'victory',
      target_kind: BattleTargetKind.OUTPOST,
      opponent: {
        id: ENEMY_ID,
        name: 'Morn',
        faction_code: FactionCode.THE_ASH_LITURGY,
        alliance_tag: 'XYZ'
      },
      units_destroyed: 5,
      points: 2140,
    })
  })

  it('names the host as opponent of an attacker and gives reinforcements their role', async () => {
    const record = {
      ...EMPTY_BATTLE_RECORD,
      biggest_battle_id: 'battle-big',
      biggest_battle_value: 10_000
    }
    setup({
      record,
      battle: biggestBattle({
        attacker: PLAYER_ID,
        defender: ENEMY_ID,
        winner: BattleWinner.ATTACKER
      }),
    })
    const as_attacker = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    expect(as_attacker.battle_record.biggest_battle).toMatchObject({
      role: 'attacker',
      outcome: 'victory',
      opponent: { id: ENEMY_ID },
      // Both sides' losses plus the standing stack destroyed with the capture.
      units_destroyed: 6,
    })

    vi.restoreAllMocks()
    setup({
      record,
      battle: biggestBattle({
        attacker: ENEMY_ID,
        defender: 'host',
        winner: BattleWinner.DRAW
      }),
    })
    const as_reinforcement = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    expect(as_reinforcement.battle_record.biggest_battle).toMatchObject({
      role: 'reinforcement',
      outcome: 'draw',
      opponent: { id: ENEMY_ID }
    })
  })

  it('reduces a system player\'s profile: no ranks, join date or achievements, record present', async () => {
    const repository = setup({
      system_controlled: true,
      record: {
        ...EMPTY_BATTLE_RECORD,
        defenses_lost: 7
      },
    })
    const achievements = vi.fn()
    vi.spyOn(Factory, 'getPlayerAchievementPort').mockReturnValue({ listPublicAchievements: achievements } as PlayerAchievementPort)

    const profile = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })

    expect(profile.system_controlled).toBe(true)
    expect(profile.ranks).toBeNull()
    expect(profile.joined_at).toBeNull()
    expect(profile.achievements).toEqual([])
    expect(profile.title_code).toBeNull()
    expect(profile.battle_record.defenses_lost).toBe(7)
    expect(achievements).not.toHaveBeenCalled()
    expect(repository.ranking.findLatestSnapshot).not.toHaveBeenCalled()
  })

  it('passes public achievements and the title through, and is empty when nothing is earned', async () => {
    setup()
    const stub = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    expect(stub.achievements).toEqual([])
    expect(stub.title_code).toBeNull()

    const views = [
      {
        code: 'builder',
        tier: 'silver' as const,
        earned_at: 3_000,
        backfilled: false
      },
      {
        code: 'builder',
        tier: 'bronze' as const,
        earned_at: 1_000,
        backfilled: true
      },
    ]
    vi.spyOn(Factory, 'getPlayerAchievementPort').mockReturnValue({
      listPublicAchievements: vi.fn(async () => ({
        title_code: 'builder',
        achievements: views
      })),
    })
    const profile = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    expect(profile.achievements).toEqual(views)
    expect(profile.title_code).toBe('builder')
  })

  it('sets the viewer flags and skips the block lookup on the own profile', async () => {
    const repository = setup({ blocked: true })
    const other = await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    expect(other.viewer).toEqual({
      is_self: false,
      has_blocked: true
    })
    expect(repository.player_block.isBlocked).toHaveBeenCalledWith({
      blocker_id: VIEWER_ID,
      blocked_id: PLAYER_ID
    })

    repository.player_block.isBlocked.mockClear()
    const own = await new PlayerProfileQuery().run({
      viewer_id: PLAYER_ID,
      player_id: PLAYER_ID
    })
    expect(own.viewer).toEqual({
      is_self: true,
      has_blocked: false
    })
    expect(repository.player_block.isBlocked).not.toHaveBeenCalled()
  })

  it('reads a constant number of times, whatever the record holds', async () => {
    const repository = setup({
      record: {
        ...EMPTY_BATTLE_RECORD,
        attacks_won: 500,
        biggest_battle_id: 'battle-big',
        biggest_battle_value: 10_000
      },
      battle: biggestBattle({
        attacker: PLAYER_ID,
        defender: ENEMY_ID,
        winner: BattleWinner.ATTACKER
      }),
    })
    await new PlayerProfileQuery().run({
      viewer_id: VIEWER_ID,
      player_id: PLAYER_ID
    })
    // player, membership, alliance, city count, snapshot, entries, reference snapshot, reference entries,
    // 2 ranked-player counts, record, block, battle, opponent, opponent tag, and the achievements port (slice 052):
    // player, achievements, title, and the territory size (slice 065).
    expect(totalCalls(repository)).toBe(19)
  })
})
