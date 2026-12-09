import { CommunicationListReportQuery } from '#app/query/communication/report/list'
import { Factory } from '#app/factory'
import { Repository } from '#app/port/repository/generic'
import type { ReportListEntry } from '#app/port/repository/report'
import { BattleWinner } from '#core/combat/value/battle-winner'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { id } from '#shared/identification'

describe('CommunicationListReportQuery', () => {
  const player_id = id()
  let entries: ReportListEntry[]
  let repository: Pick<Repository, 'report'>

  const reportOf = (type: ReportType, was_read = true): ReportEntity => ReportEntity.create({
    id: id(),
    player_id,
    destination: {
      x: 1,
      y: 1
    },
    origin: {
      x: 0,
      y: 0
    },
    troops: [],
    type,
    recorded_at: 1,
    was_read
  })

  const entry = (type: ReportType, extra: Partial<ReportListEntry> = {}): ReportListEntry => ({
    report: reportOf(type),
    battle: null,
    spy: null,
    ...extra,
  })

  const mockList = (list: ReportListEntry[]) => {
    entries = list
    repository = {
      report: {
        list: vi.fn().mockResolvedValue({
          reports: entries,
          total: entries.length
        })
      } as unknown as Repository['report']
    }
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
  }

  beforeEach(() => {
    mockList([ entry(ReportType.BASE) ])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the list items for the player on page 1', async () => {
    const result = await new CommunicationListReportQuery().run({
      player_id,
      page: 1
    })

    const [ only ] = entries
    expect(result.reports).toEqual([
      {
        id: only.report.id,
        type: ReportType.BASE,
        recorded_at: 1,
        was_read: true,
        origin: {
          x: 0,
          y: 0
        },
        destination: {
          x: 1,
          y: 1
        },
        outcome: null,
      },
    ])
    expect(result.total).toBe(1)
    expect(repository.report.list).toHaveBeenCalledWith({
      player_id,
      limit: 10,
      offset: 0
    })
  })

  it('uses offset for page 2', async () => {
    await new CommunicationListReportQuery().run({
      player_id,
      page: 2
    })

    expect(repository.report.list).toHaveBeenCalledWith({
      player_id,
      limit: 10,
      offset: 10
    })
  })

  it('forwards was_read filter to repository', async () => {
    await new CommunicationListReportQuery().run({
      player_id,
      page: 1,
      was_read: false
    })

    expect(repository.report.list).toHaveBeenCalledWith({
      player_id,
      limit: 10,
      offset: 0,
      was_read: false
    })
  })

  it('keeps the repository order: unread first (slice 075)', async () => {
    const unread = entry(ReportType.BASE, { report: reportOf(ReportType.BASE, false) })
    const read = entry(ReportType.BASE)
    mockList([
      unread,
      read
    ])

    const result = await new CommunicationListReportQuery().run({
      player_id,
      page: 1
    })

    expect(result.reports.map(report => report.id)).toEqual([
      unread.report.id,
      read.report.id
    ])
  })

  it('maps each row to its outcome word (slice 075)', async () => {
    const battle = (perspective: ReportPerspective, winner: BattleWinner) => entry(ReportType.BATTLE, {
      battle: {
        perspective,
        winner
      }
    })
    mockList([
      battle(ReportPerspective.ATTACKER, BattleWinner.ATTACKER),
      battle(ReportPerspective.ATTACKER, BattleWinner.DEFENDER),
      battle(ReportPerspective.DEFENDER, BattleWinner.DEFENDER),
      battle(ReportPerspective.REINFORCEMENT, BattleWinner.ATTACKER),
      battle(ReportPerspective.DEFENDER, BattleWinner.DRAW),
      entry(ReportType.BATTLE),
      entry(ReportType.SPY, {
        spy: {
          success: true,
          aborted: false
        }
      }),
      entry(ReportType.SPY, {
        spy: {
          success: false,
          aborted: false
        }
      }),
      entry(ReportType.SPY, {
        spy: {
          success: false,
          aborted: true
        }
      }),
      entry(ReportType.SPY_DETECTED, {
        spy: {
          success: true,
          aborted: false
        }
      }),
      entry(ReportType.TRANSPORT),
    ])

    const result = await new CommunicationListReportQuery().run({
      player_id,
      page: 1
    })

    expect(result.reports.map(report => report.outcome)).toEqual([
      'victory',
      'defeat',
      'victory',
      'defeat',
      'draw',
      null,
      'success',
      'failure',
      'cancelled',
      null,
      null,
    ])
  })
})
