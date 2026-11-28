import { Factory } from '#adapter/factory'
import { AllianceGetQuery } from '#query/alliance/get'
import { Repository } from '#app/port/repository/generic'
import { AllianceRole } from '#core/alliance/constant/role'
import { AllianceEntity } from '#core/alliance/entity'
import { AllianceError } from '#core/alliance/error'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'

describe('AllianceGetQuery', () => {
  const alliance = AllianceEntity.create({
    id: 'alliance-1',
    name: 'Les Rouilleurs',
    tag: 'ABC',
    description: '',
    faction_code: FactionCode.THE_CONFEDERATION,
    created_at: 0,
  })
  const member = (player_id: string, role: AllianceRole) => ({
    alliance_id: alliance.id,
    player_id,
    role,
    joined_at: 0
  })
  const names: Record<string, string> = {
    p1: 'Zelda',
    p2: 'Albin',
    p3: 'Rivet',
    p4: 'Bruno',
  }

  beforeEach(() => {
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      alliance: {
        findById: vi.fn(async (id: string) => id === alliance.id ? alliance : null),
        listMembers: vi.fn(async () => [
          member('p1', AllianceRole.MEMBRE),
          member('p2', AllianceRole.MEMBRE),
          member('p3', AllianceRole.CHEF),
          member('p4', AllianceRole.OFFICIER),
        ]),
      },
      player: {
        listByIds: vi.fn(async (ids: string[]) => ids.map(id => PlayerEntity.create({
          id,
          name: names[id],
          faction_code: FactionCode.THE_CONFEDERATION,
          system_controlled: false,
        }))),
      },
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists the members by role then name, with the chef (slice 054)', async () => {
    const result = await new AllianceGetQuery().run({ alliance_id: alliance.id })

    expect(result.member_count).toBe(4)
    expect(result.chef).toEqual({
      id: 'p3',
      name: 'Rivet'
    })
    expect(result.members).toEqual([
      {
        player_id: 'p3',
        name: 'Rivet',
        role: AllianceRole.CHEF
      },
      {
        player_id: 'p4',
        name: 'Bruno',
        role: AllianceRole.OFFICIER
      },
      {
        player_id: 'p2',
        name: 'Albin',
        role: AllianceRole.MEMBRE
      },
      {
        player_id: 'p1',
        name: 'Zelda',
        role: AllianceRole.MEMBRE
      },
    ])
  })

  it('answers alliance:not-found for an unknown alliance', async () => {
    await expect(new AllianceGetQuery().run({ alliance_id: 'nope' })).rejects.toThrow(AllianceError.NOT_FOUND)
  })
})
