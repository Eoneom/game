import type { MockInstance } from 'vitest'
import { CommunicationGetReportQuery } from '#app/query/communication/report/get'
import { Factory } from '#app/factory'
import { Repository } from '#app/port/repository/generic'
import { BattleTargetKind } from '#core/combat/value/battle-target-kind'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { CommunicationError } from '#core/communication/error'
import { FactionCode } from '#core/faction/constant/code'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { id } from '#shared/identification'

describe('CommunicationGetReportQuery', () => {
  const player_id = id()
  const other_player_id = id()
  const report_id = id()
  let report: ReportEntity
  let repository: Pick<Repository, 'report'>

  beforeEach(() => {
    report = ReportEntity.create({
      id: report_id,
      player_id,
      destination: {
        x: 1,
        y: 1 },
      origin: {
        x: 0,
        y: 0 },
      troops: [],
      type: ReportType.EXPLORATION,
      recorded_at: 0,
      was_read: false
    })
    repository = { report: { getById: vi.fn().mockResolvedValue(report) } as unknown as Repository['report'] }
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('throws when report is not owned by player', async () => {
    const other = ReportEntity.create({
      ...report,
      player_id: other_player_id
    })
    ;(repository.report.getById as MockInstance).mockResolvedValue(other)

    await expect(new CommunicationGetReportQuery().run({
      player_id,
      report_id 
    })).rejects.toThrow(CommunicationError.REPORT_NOT_OWNER)
  })

  it('returns report', async () => {
    const result = await new CommunicationGetReportQuery().run({
      player_id,
      report_id 
    })

    expect(result.report).toBe(report)
    expect(repository.report.getById).toHaveBeenCalledWith(report_id)
  })

  it('returns the trade details with the counterparty display name (slice 035)', async () => {
    const trade_report = ReportEntity.create({
      ...report,
      type: ReportType.TRADE,
    })
    const metadata = {
      order_id: 'order-id',
      side: 'buy',
      resource: 'plastic',
      lots: 2,
      price: 7,
      refunded_water: 0,
      city: {
        id: 'c1',
        name: 'Here',
        coordinates: {
          x: 0,
          y: 0
        }
      },
      counterparty_city: {
        id: 'c2',
        name: 'There',
        coordinates: {
          x: 3,
          y: 0
        }
      },
      outgoing_arrive_at: 10,
      incoming_arrive_at: 12,
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      report: {
        getById: vi.fn().mockResolvedValue(trade_report),
        getTradeByReportId: vi.fn().mockResolvedValue({
          counterparty_player_id: other_player_id,
          metadata
        }),
      },
      player: {
        listByIds: vi.fn().mockResolvedValue([
          {
            id: other_player_id,
            name: 'Bob'
          }
        ])
      },
      alliance: { listTagsByPlayerIds: vi.fn().mockResolvedValue([]) },
    } as unknown as Repository)

    const result = await new CommunicationGetReportQuery().run({
      player_id,
      report_id
    })

    expect(result.trade).toEqual({
      ...metadata,
      counterparty_player_id: other_player_id,
      counterparty_name: 'Bob',
    })
  })

  describe('battle reports', () => {
    const battle_metadata = {
      battle_id: 'battle-id',
      movement_id: 'movement-id',
      perspective: ReportPerspective.ATTACKER,
      attacker_player_id: player_id,
      defender_player_id: other_player_id,
      attacker_faction_code: FactionCode.THE_CONFEDERATION,
      defender_faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      target_kind: BattleTargetKind.FIELD,
      target_id: null,
      winner: BattleWinner.ATTACKER,
      attacker_strategy: CombatStrategy.BALANCED,
      defender_strategy: CombatStrategy.BALANCED,
      rounds_played: 1,
      outcome: {
        occupied: true,
        destroyed_temp_outpost: false,
        loot_applied: false,
        attacker_retreated: false,
      },
      casualties_attacker: [],
      casualties_defender: [],
      round_summaries: [],
    }

    function mockBattle(
      state_json: Record<string, unknown>,
      overrides: Record<string, unknown> = {},
      city_find = vi.fn().mockResolvedValue(null)
    ) {
      const battle_report = ReportEntity.create({
        ...report,
        type: ReportType.BATTLE,
      })
      const battle_get = vi.fn().mockResolvedValue({ state_json })
      vi.spyOn(Factory, 'getRepository').mockReturnValue({
        report: {
          getById: vi.fn().mockResolvedValue(battle_report),
          getBattleMetadataByReportId: vi.fn().mockResolvedValue({
            ...battle_metadata,
            ...overrides,
          }),
        },
        battle: { getById: battle_get },
        city: { findById: city_find },
        player: { listByIds: vi.fn().mockResolvedValue([]) },
        alliance: { listTagsByPlayerIds: vi.fn().mockResolvedValue([]) },
      } as unknown as Repository)
      return battle_get
    }

    it('adds the modifiers snapshotted in battle state_json', async () => {
      const battle_get = mockBattle({
        attacker_modifiers: {
          attack: 1.09,
          life: 1.06
        },
        defender_modifiers: {
          attack: 1,
          life: 1.03
        },
      })

      const result = await new CommunicationGetReportQuery().run({
        player_id,
        report_id
      })

      expect(battle_get).toHaveBeenCalledWith('battle-id')
      expect(result.battle?.attacker_modifiers).toEqual({
        attack: 1.09,
        life: 1.06
      })
      expect(result.battle?.defender_modifiers).toEqual({
        attack: 1,
        life: 1.03
      })
    })

    it('adds the battle cell terrain and the defender multiplier (slice 055)', async () => {
      mockBattle({
        terrain: 'hills',
        defender_modifiers: {
          attack: 1,
          life: 1,
          terrain: 1.15,
        },
      })

      const result = await new CommunicationGetReportQuery().run({
        player_id,
        report_id
      })

      expect(result.battle?.terrain).toEqual({
        id: 'hills',
        defense_multiplier: 1.15,
      })
    })

    it('has no terrain line on battles started before slice 055', async () => {
      mockBattle({})

      const result = await new CommunicationGetReportQuery().run({
        player_id,
        report_id
      })

      expect(result.battle?.terrain).toBeUndefined()
    })

    describe('target name (slice 075)', () => {
      it('names a city target by its current name', async () => {
        const city_find = vi.fn().mockResolvedValue({ name: 'Bourg-Sud' })
        mockBattle({}, {
          target_kind: BattleTargetKind.CITY,
          target_id: 'city-id',
        }, city_find)

        const result = await new CommunicationGetReportQuery().run({
          player_id,
          report_id
        })

        expect(city_find).toHaveBeenCalledWith('city-id')
        expect(result.battle?.target_name).toBe('Bourg-Sud')
      })

      it('is null for a city that no longer exists', async () => {
        mockBattle({}, {
          target_kind: BattleTargetKind.CITY,
          target_id: 'gone-id',
        })

        const result = await new CommunicationGetReportQuery().run({
          player_id,
          report_id
        })

        expect(result.battle?.target_name).toBeNull()
      })

      it.each([
        BattleTargetKind.OUTPOST,
        BattleTargetKind.FIELD,
        BattleTargetKind.MOVEMENT,
      ])('is null for a %s target, without a city lookup', async target_kind => {
        const city_find = vi.fn()
        mockBattle({}, {
          target_kind,
          target_id: 'target-id',
        }, city_find)

        const result = await new CommunicationGetReportQuery().run({
          player_id,
          report_id
        })

        expect(city_find).not.toHaveBeenCalled()
        expect(result.battle?.target_name).toBeNull()
      })
    })

    describe('own survivors (slice 075)', () => {
      const state_json = {
        attacker_stacks: [
          {
            code: 'legionnaire',
            count: 7,
          },
        ],
        defender_stacks: [
          {
            code: 'war_machine',
            count: 2,
          },
          {
            kind: 'defense',
            code: 'turret',
            count: 1,
          },
          {
            kind: 'militia',
            count: 4,
          },
          {
            code: 'legionnaire',
            count: 3,
            player_id: 'ally-id',
          },
        ],
      }

      it('gives the attacker its final stacks', async () => {
        mockBattle(state_json)

        const result = await new CommunicationGetReportQuery().run({
          player_id,
          report_id
        })

        expect(result.battle?.own_survivors).toEqual([
          {
            code: 'legionnaire',
            count: 7,
          },
        ])
      })

      it('gives the defender its troops, defenses and militia, without the reinforcement stacks', async () => {
        mockBattle(state_json, {
          perspective: ReportPerspective.DEFENDER,
          attacker_player_id: other_player_id,
          defender_player_id: player_id,
        })

        const result = await new CommunicationGetReportQuery().run({
          player_id,
          report_id
        })

        expect(result.battle?.own_survivors).toEqual(state_json.defender_stacks.slice(0, 3))
      })

      it('gives a reinforcement only its own player id\'s stacks', async () => {
        mockBattle({
          ...state_json,
          defender_stacks: [
            ...state_json.defender_stacks,
            {
              code: 'explorer',
              count: 9,
              player_id,
            },
          ],
        }, {
          perspective: ReportPerspective.REINFORCEMENT,
          attacker_player_id: other_player_id,
          defender_player_id: 'host-id',
        })

        const result = await new CommunicationGetReportQuery().run({
          player_id,
          report_id
        })

        expect(result.battle?.own_survivors).toEqual([
          {
            code: 'explorer',
            count: 9,
            player_id,
          },
        ])
      })

      it('is null when the battle state has no stacks', async () => {
        mockBattle({})

        const result = await new CommunicationGetReportQuery().run({
          player_id,
          report_id
        })

        expect(result.battle?.own_survivors).toBeNull()
      })
    })

    it('defaults to neutral modifiers for battles started before slice 027', async () => {
      mockBattle({})

      const result = await new CommunicationGetReportQuery().run({
        player_id,
        report_id
      })

      expect(result.battle?.attacker_modifiers).toEqual({
        attack: 1,
        life: 1
      })
      expect(result.battle?.defender_modifiers).toEqual({
        attack: 1,
        life: 1
      })
    })
  })
})
