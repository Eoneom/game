import { Factory } from '#adapter/factory'
import { AllianceMineQuery } from '#query/alliance/mine'
import { Repository } from '#app/port/repository/generic'
import { AllianceRole } from '#core/alliance/constant/role'
import { AllianceEntity } from '#core/alliance/entity'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'

/** Slice 073: the route refusals the handler read from the repository now come with the query. */
describe('AllianceMineQuery', () => {
  const viewer = PlayerEntity.initPlayer({
    name: 'Veilleur',
    faction_code: FactionCode.THE_CONFEDERATION
  })
  const ally = PlayerEntity.initPlayer({
    name: 'Allié',
    faction_code: FactionCode.THE_CONFEDERATION
  })
  const alliance = AllianceEntity.create({
    id: 'alliance-1',
    name: 'Les Rouilleurs',
    tag: 'ABC',
    description: '',
    faction_code: FactionCode.THE_CONFEDERATION,
    created_at: 0,
  })
  const listRefusals = vi.fn()
  let membership: { alliance_id: string, player_id: string, role: AllianceRole, joined_at: number } | null

  beforeEach(() => {
    listRefusals.mockReset().mockResolvedValue([ ally.id ])
    membership = null
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player: {
        get: vi.fn(async () => viewer),
        listByIds: vi.fn(async () => [
          viewer,
          ally
        ]),
      },
      alliance: {
        findMembership: vi.fn(async () => membership),
        get: vi.fn(async () => alliance),
        listMembers: vi.fn(async () => [
          {
            alliance_id: alliance.id,
            player_id: viewer.id,
            role: AllianceRole.CHEF,
            joined_at: 1
          },
          {
            alliance_id: alliance.id,
            player_id: ally.id,
            role: AllianceRole.MEMBRE,
            joined_at: 2
          },
        ]),
      },
      resource_route: { listRefusals },
      city: { list: vi.fn(async () => []) },
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns the route refusals of a player without an alliance', async () => {
    const result = await new AllianceMineQuery().run({ player_id: viewer.id })

    expect(listRefusals).toHaveBeenCalledWith(viewer.id)
    expect(result).toEqual({
      alliance: null,
      cooldown_until: null,
      route_refused_player_ids: [ ally.id ],
    })
  })

  it('returns the alliance with its members and the route refusals', async () => {
    membership = {
      alliance_id: alliance.id,
      player_id: viewer.id,
      role: AllianceRole.CHEF,
      joined_at: 1
    }

    const result = await new AllianceMineQuery().run({ player_id: viewer.id })

    expect(result.route_refused_player_ids).toEqual([ ally.id ])
    expect(result.alliance).toMatchObject({
      entity: alliance,
      viewer_role: AllianceRole.CHEF,
      members: [
        {
          player_id: viewer.id,
          name: 'Veilleur',
          cities: []
        },
        {
          player_id: ally.id,
          name: 'Allié',
          cities: []
        },
      ],
    })
  })
})
