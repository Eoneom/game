import { CommunicationGetReportQuery } from '#app/query/communication/report/get'
import { Factory } from '#app/factory'
import type { Repository } from '#app/port/repository/generic'
import { ReportPerspective } from '#core/combat/value/report-perspective'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'

const PLAYER = 'player-viewer'
const OTHER = 'player-other'
const REPORT_ID = 'report-1'

/**
 * The detail of each report type (slices 033–070): the metadata row joined to the report, `[TAG] Name` labels of the
 * players it mentions, and the bare report when the row is missing.
 */
describe('CommunicationGetReportQuery per report type', () => {
  /** Rows by repository method; a missing key answers `null`. */
  let rows: Record<string, unknown>

  const install = (type: ReportType) => {
    const report = ReportEntity.create({
      id: REPORT_ID,
      player_id: PLAYER,
      destination: {
        x: 1,
        y: 1,
      },
      origin: {
        x: 0,
        y: 0,
      },
      troops: [],
      type,
      recorded_at: 0,
      was_read: false,
    })
    const row = (name: string) => vi.fn(async () => rows[name] ?? null)
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      report: {
        getById: vi.fn(async () => report),
        getSpyMetadataByReportId: row('spy'),
        getTradeByReportId: row('trade'),
        getExpeditionByReportId: row('expedition'),
        getWorldEventByReportId: row('world_event'),
        getGuildByReportId: row('guild'),
        getCaravanByReportId: row('caravan'),
        getRelicByReportId: row('relic'),
        getReinforcementOwnerByReportId: row('reinforcement'),
        getBattleMetadataByReportId: row('battle'),
        getInterceptionByReportId: row('interception'),
      },
      resource_route: { getDeliveryMetadata: row('delivery') },
      terraform: { getReportMetadata: row('terraform') },
      map_knowledge: {
        getReportMap: row('map'),
        getContactReport: row('contact'),
      },
      territory: {
        getPassageReport: row('passage'),
        getPostReport: row('post'),
        getRebaseReason: row('rebase'),
      },
      occupation: {
        getReport: row('occupation'),
        getSabotageReport: row('sabotage'),
      },
      battle: { getById: vi.fn(async () => ({ state_json: rows.state_json ?? {} })) },
      player: {
        listByIds: vi.fn(async (ids: string[]) => ids.filter(id => id === OTHER || id === PLAYER).map(id => ({
          id,
          name: id === OTHER ? 'Other' : 'Viewer',
        }))),
      },
      alliance: {
        listTagsByPlayerIds: vi.fn(async (ids: string[]) => ids.includes(OTHER)
          ? [
            {
              player_id: OTHER,
              alliance_id: 'a',
              tag: 'TAG',
            },
          ]
          : []),
      },
    } as unknown as Repository)
    return report
  }

  const get = async (type: ReportType) => {
    const report = install(type)
    const result = await new CommunicationGetReportQuery().run({
      player_id: PLAYER,
      report_id: REPORT_ID,
    })
    expect(result.report).toBe(report)
    return result
  }

  beforeEach(() => {
    rows = {}
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ReportType.SPY,
    ReportType.SPY_DETECTED,
    ReportType.TRADE,
    ReportType.EXPEDITION,
    ReportType.WORLD_EVENT,
    ReportType.GUILD,
    ReportType.CARAVAN,
    ReportType.RELIC,
    ReportType.DELIVERY,
    ReportType.TERRAFORM,
    ReportType.REINFORCEMENT,
    ReportType.BATTLE,
    ReportType.EXPLORATION,
    ReportType.TERRITORY_PASSAGE,
    ReportType.TERRITORY_POST,
    ReportType.OCCUPATION,
    ReportType.OCCUPATION_SABOTAGE,
    ReportType.INTERCEPTION,
    ReportType.CONTACT,
    ReportType.TRANSPORT,
  ])('answers the bare %s report when its detail row is missing', async type => {
    expect(Object.keys(await get(type))).toEqual([ 'report' ])
  })

  it('splits spy reports between the spy and the spied', async () => {
    rows.spy = { troops: [] }
    expect((await get(ReportType.SPY)).spy).toEqual({ troops: [] })
    const detected = await get(ReportType.SPY_DETECTED)
    expect(detected.spy_detected).toEqual({ troops: [] })
    expect(detected.spy).toBeUndefined()
  })

  it('joins the expedition, world event, guild, caravan, relic and terraform rows', async () => {
    rows = {
      expedition: { metadata: { site: 'bunker' } },
      world_event: {
        world_event_id: 'we-1',
        metadata: { code: 'ash_night' },
      },
      guild: {
        job_id: 'job-1',
        metadata: { service: 'raise' },
      },
      caravan: { lots: 3 },
      relic: { metadata: { power_id: 'p' } },
      terraform: { tier: 2 },
    }
    expect((await get(ReportType.EXPEDITION)).expedition).toEqual({ site: 'bunker' })
    expect((await get(ReportType.WORLD_EVENT)).world_event).toEqual({
      code: 'ash_night',
      world_event_id: 'we-1',
    })
    expect((await get(ReportType.GUILD)).guild).toEqual({
      service: 'raise',
      job_id: 'job-1',
    })
    expect((await get(ReportType.CARAVAN)).caravan).toEqual({ lots: 3 })
    expect((await get(ReportType.RELIC)).relic).toEqual({ power_id: 'p' })
    expect((await get(ReportType.TERRAFORM)).terraform).toEqual({ tier: 2 })
  })

  it('adds the mapped cells to an expedition or exploration report', async () => {
    rows = {
      expedition: { metadata: { site: 'tower' } },
      map: { revealed: 9 },
    }
    expect(await get(ReportType.EXPEDITION)).toMatchObject({
      expedition: { site: 'tower' },
      map: { revealed: 9 },
    })
    expect((await get(ReportType.EXPLORATION)).map).toEqual({ revealed: 9 })
  })

  it('names the sender of a delivery and the owner of a reinforcement', async () => {
    rows = {
      delivery: {
        sender_player_id: OTHER,
        route_name: 'Supply',
      },
      reinforcement: OTHER,
    }
    expect((await get(ReportType.DELIVERY)).delivery).toEqual({
      sender_player_id: OTHER,
      route_name: 'Supply',
      sender_name: '[TAG] Other',
    })
    expect((await get(ReportType.REINFORCEMENT)).reinforcement).toEqual({
      owner_player_id: OTHER,
      owner_name: '[TAG] Other',
    })

    rows = {
      delivery: {
        sender_player_id: 'player-gone',
        route_name: 'Old',
      },
      reinforcement: 'player-gone',
    }
    expect((await get(ReportType.DELIVERY)).delivery?.sender_name).toBe('')
    expect((await get(ReportType.REINFORCEMENT)).reinforcement?.owner_name).toBe('')
  })

  it('names both sides of a battle and blanks unknown players', async () => {
    rows.battle = {
      battle_id: 'b1',
      perspective: ReportPerspective.ATTACKER,
      attacker_player_id: PLAYER,
      defender_player_id: 'player-gone',
    }
    expect((await get(ReportType.BATTLE)).battle_players).toEqual({
      attacker_name: 'Viewer',
      defender_name: '',
    })
  })

  it('shows a reinforcement perspective with its owner\'s modifiers and the host\'s fortification', async () => {
    rows.battle = {
      battle_id: 'b1',
      perspective: ReportPerspective.REINFORCEMENT,
      attacker_player_id: OTHER,
      defender_player_id: OTHER,
    }
    rows.state_json = {
      terrain: 'not-a-terrain',
      defender_modifiers: {
        attack: 1,
        life: 1,
        fortification: 1.2,
      },
      defender_owner_modifiers: {
        [PLAYER]: {
          attack: 1.3,
          life: 1.1,
        },
      },
    }
    const result = await get(ReportType.BATTLE)
    expect(result.battle?.terrain).toBeUndefined()
    expect(result.battle?.defender_modifiers).toEqual({
      attack: 1.3,
      life: 1.1,
      fortification: 1.2,
    })

    rows.state_json = {
      defender_modifiers: {
        attack: 1,
        life: 1,
      },
      defender_owner_modifiers: {
        [PLAYER]: {
          attack: 1.3,
          life: 1.1,
        },
      },
    }
    expect((await get(ReportType.BATTLE)).battle?.defender_modifiers).toEqual({
      attack: 1.3,
      life: 1.1,
    })

    rows.state_json = { defender_owner_modifiers: { [OTHER]: { attack: 2 } } }
    expect((await get(ReportType.BATTLE)).battle?.defender_modifiers).toEqual({
      attack: 1,
      life: 1,
    })
  })

  it('adds the territory passages and posts', async () => {
    rows = {
      passage: { metadata: { passages: [] } },
      post: { metadata: { posts: [] } },
    }
    expect((await get(ReportType.TERRITORY_PASSAGE)).territory_passage).toEqual({ passages: [] })
    expect((await get(ReportType.TERRITORY_POST)).territory_post).toEqual({ posts: [] })
  })

  it('names both sides of an occupation and of a sabotage report', async () => {
    const metadata = {
      owner_player_id: PLAYER,
      occupier_player_id: OTHER,
    }
    rows = {
      occupation: {
        ...metadata,
        kind: 'start',
      },
      sabotage: {
        ...metadata,
        losses: [],
      },
    }
    expect((await get(ReportType.OCCUPATION)).occupation).toEqual({
      ...metadata,
      kind: 'start',
      owner_name: 'Viewer',
      occupier_name: '[TAG] Other',
    })
    const sabotage = await get(ReportType.OCCUPATION_SABOTAGE)
    expect(sabotage.occupation_sabotage).toEqual({
      ...metadata,
      losses: [],
      owner_name: 'Viewer',
      occupier_name: '[TAG] Other',
    })
    expect(sabotage.occupation).toBeUndefined()

    rows.occupation = {
      owner_player_id: 'player-gone',
      occupier_player_id: 'player-lost',
    }
    expect((await get(ReportType.OCCUPATION)).occupation).toMatchObject({
      owner_name: '',
      occupier_name: '',
    })
  })

  it('names the owner of an intercepted movement when there is one', async () => {
    rows.interception = {
      reason: 'escaped',
      target_owner_player_id: OTHER,
    }
    expect((await get(ReportType.INTERCEPTION)).interception).toEqual({
      reason: 'escaped',
      target_owner_player_id: OTHER,
      target_owner_name: '[TAG] Other',
    })
    rows.interception = {
      reason: 'horde',
      target_owner_player_id: null,
    }
    expect((await get(ReportType.INTERCEPTION)).interception?.target_owner_name).toBeNull()
    rows.interception = {
      reason: 'escaped',
      target_owner_player_id: 'player-gone',
    }
    expect((await get(ReportType.INTERCEPTION)).interception?.target_owner_name).toBeNull()
  })

  it('names the other player of a contact report, blank for an unknown or missing one', async () => {
    rows.contact = { other_player_id: OTHER }
    expect((await get(ReportType.CONTACT)).contact).toEqual({
      other_player_id: OTHER,
      other_name: '[TAG] Other',
    })
    rows.contact = { other_player_id: null }
    expect((await get(ReportType.CONTACT)).contact?.other_name).toBe('')
    rows.contact = { other_player_id: 'player-gone' }
    expect((await get(ReportType.CONTACT)).contact?.other_name).toBe('')
  })

  it('reads a rebase as outpost_limit by default and names a territory claimant with its tag', async () => {
    expect((await get(ReportType.REBASE)).rebase).toEqual({
      reason: 'outpost_limit',
      claimant: null,
    })
    rows.rebase = {
      reason: 'territory_claimed',
      claimant_player_id: null,
    }
    expect((await get(ReportType.REBASE)).rebase).toEqual({
      reason: 'territory_claimed',
      claimant: null,
    })
    rows.rebase = {
      reason: 'territory_claimed',
      claimant_player_id: OTHER,
    }
    expect((await get(ReportType.REBASE)).rebase).toEqual({
      reason: 'territory_claimed',
      claimant: {
        id: OTHER,
        name: 'Other',
        alliance_tag: 'TAG',
      },
    })
    rows.rebase = {
      reason: 'territory_claimed',
      claimant_player_id: PLAYER,
    }
    expect((await get(ReportType.REBASE)).rebase?.claimant).toEqual({
      id: PLAYER,
      name: 'Viewer',
      alliance_tag: null,
    })
    rows.rebase = {
      reason: 'territory_claimed',
      claimant_player_id: 'player-gone',
    }
    expect((await get(ReportType.REBASE)).rebase?.claimant).toBeNull()
  })
})
