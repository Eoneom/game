import { Factory } from '#adapter/factory'
import type { Repository } from '#app/port/repository/generic'
import { EngineGuildPort } from '#app/service/guild/engine'
import { BuildingCode } from '#core/building/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { GuildCode } from '#core/guild/constant/code'
import {
  ENGINEER_SPEED_CAP,
  ENGINEER_SPEED_EACH,
} from '#core/guild/constant/rules'
import { GuildError } from '#core/guild/error'
import {
  GuildService,
  NEUTRAL_GUILD_BONUSES,
} from '#core/guild/service'
import {
  EMPTY_GUILD_PLAYER_STATE,
  type GuildMembership,
} from '#core/guild/type'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import * as time from '#shared/time'

const AT = 1_700_000_000_000

const membership = (overrides: Partial<GuildMembership> = {}): GuildMembership => ({
  player_id: 'p1',
  faction_code: FactionCode.THE_CONFEDERATION,
  system_controlled: false,
  guild_code: null,
  joined_at: null,
  left_at: null,
  change_count: 0,
  boost_steps: 0,
  strikes: {
    at: [],
    ban_until: null
  },
  state: { ...EMPTY_GUILD_PLAYER_STATE },
  ...overrides,
})

const bindRepository = (repository: Record<string, unknown>) => {
  vi.spyOn(Factory, 'getRepository').mockReturnValue(repository as unknown as Repository)
}

/** Slice 056: the guild engine behind the port, read from the repository (moved to app/ by slice 073). */
describe('EngineGuildPort', () => {
  const port = new EngineGuildPort()

  beforeEach(() => {
    vi.spyOn(time, 'now').mockReturnValue(AT)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('bonuses', () => {
    it('reads no technology for a player outside any guild', async () => {
      const list = vi.fn()
      const outside = membership()
      bindRepository({
        guild: { getMembership: async () => outside },
        technology: { list },
      })

      expect(await port.bonuses({ player_id: 'p1' })).toEqual(GuildService.bonuses({
        membership: outside,
        at: AT
      }))
      expect(list).not.toHaveBeenCalled()
    })

    it('folds the four guild technologies of a member', async () => {
      const member = membership({
        guild_code: GuildCode.SCHOLARS,
        joined_at: AT - 1_000
      })
      const list = vi.fn(async () => [ {
        code: TechnologyCode.SCHOLARS_METHOD,
        level: 3
      } ])
      bindRepository({
        guild: { getMembership: async () => member },
        technology: { list },
      })

      expect(await port.bonuses({ player_id: 'p1' })).toEqual(GuildService.bonuses({
        membership: member,
        technology_levels: { [TechnologyCode.SCHOLARS_METHOD]: 3 },
        at: AT,
      }))
      expect(list).toHaveBeenCalledWith({
        player_id: 'p1',
        codes: [
          TechnologyCode.BUILDERS_PREFAB,
          TechnologyCode.SCHOLARS_REVERSE,
          TechnologyCode.SCHOLARS_METHOD,
          TechnologyCode.DIGGERS_STRATIGRAPHY,
        ],
      })
    })

    it('answers the bonuses of several players in one read, neutral for an unknown player', async () => {
      const member = membership({
        player_id: 'p1',
        guild_code: GuildCode.BUILDERS,
        joined_at: AT - 1_000
      })
      const outside = membership({ player_id: 'p2' })
      bindRepository({ guild: { listMemberships: async () => [ member, outside ] } })

      const bonuses = await port.bonusesOf({
        players: [
          {
            player_id: 'p1',
            technology_levels: {
              [TechnologyCode.BUILDERS_PREFAB]: 2,
              [TechnologyCode.ARCHITECTURE]: 5
            }
          },
          {
            player_id: 'p2',
            technology_levels: { [TechnologyCode.BUILDERS_PREFAB]: 2 }
          },
          {
            player_id: 'p3',
            technology_levels: {}
          },
        ],
        at: AT,
      })

      expect(bonuses.get('p1')).toEqual(GuildService.bonuses({
        membership: member,
        technology_levels: {
          [TechnologyCode.BUILDERS_PREFAB]: 2,
          [TechnologyCode.SCHOLARS_REVERSE]: 0,
          [TechnologyCode.SCHOLARS_METHOD]: 0,
          [TechnologyCode.DIGGERS_STRATIGRAPHY]: 0,
        },
        at: AT,
      }))
      expect(bonuses.get('p2')).toEqual(GuildService.bonuses({
        membership: outside,
        technology_levels: {},
        at: AT
      }))
      expect(bonuses.get('p3')).toBe(NEUTRAL_GUILD_BONUSES)
    })
  })

  it('answers the faction and guild of a player', async () => {
    bindRepository({ guild: { getMembership: async () => membership({ guild_code: GuildCode.HAULERS }) } })

    expect(await port.membershipOf({ player_id: 'p1' })).toEqual({
      faction_code: FactionCode.THE_CONFEDERATION,
      guild_code: GuildCode.HAULERS,
    })
  })

  describe('profile', () => {
    it('hides system players and players who never delivered outside a guild', async () => {
      bindRepository({ guild: { getMembership: async () => membership({ system_controlled: true }) } })
      expect(await port.profile({ player_id: 'p1' })).toBeNull()

      bindRepository({ guild: { getMembership: async () => membership() } })
      expect(await port.profile({ player_id: 'p1' })).toBeNull()

      bindRepository({
        guild: {
          getMembership: async () => membership({
            state: {
              ...EMPTY_GUILD_PLAYER_STATE,
              delivered: 4
            }
          })
        }
      })
      expect(await port.profile({ player_id: 'p1' })).toBeNull()
    })

    it('shows the guild and the deliveries of a member', async () => {
      bindRepository({
        guild: {
          getMembership: async () => membership({
            guild_code: GuildCode.BUILDERS,
            state: {
              ...EMPTY_GUILD_PLAYER_STATE,
              delivered: 7
            },
          }),
        },
      })

      expect(await port.profile({ player_id: 'p1' })).toEqual({
        guild_code: GuildCode.BUILDERS,
        name: expect.any(String),
        delivered: 7,
      })
    })
  })

  it('refuses an exclusive of another guild as dormant', async () => {
    bindRepository({ guild: { getMembership: async () => membership({ guild_code: GuildCode.BUILDERS }) } })

    await expect(port.assertUsable({
      player_id: 'p1',
      kind: 'building',
      code: BuildingCode.BUILDERS_WORKSHOP
    })).resolves.toBeUndefined()
    await expect(port.assertUsable({
      player_id: 'p1',
      kind: 'building',
      code: BuildingCode.SCHOLARS_LIBRARY
    })).rejects.toThrow(GuildError.DORMANT)
  })

  it('reads a guild building level only for the guild that owns it', async () => {
    const getLevel = vi.fn(async () => 4)
    bindRepository({
      city: {
        get: async () => ({
          id: 'c1',
          player_id: 'p1'
        })
      },
      guild: { getMembership: async () => membership({ guild_code: GuildCode.BUILDERS }) },
      building: { getLevel },
    })

    expect(await port.buildingLevel({
      city_id: 'c1',
      code: BuildingCode.BUILDERS_WORKSHOP
    })).toBe(4)
    expect(await port.buildingLevel({
      city_id: 'c1',
      code: BuildingCode.SCHOLARS_LIBRARY
    })).toBe(0)
    expect(getLevel).toHaveBeenCalledTimes(1)
  })

  describe('relayLevel', () => {
    const origin = {
      x: 1,
      y: 1
    }
    const destination = {
      x: 9,
      y: 9
    }

    it('is 0 outside the haulers', async () => {
      bindRepository({ guild: { getMembership: async () => membership({ guild_code: GuildCode.BUILDERS }) } })

      expect(await port.relayLevel({
        player_id: 'p1',
        origin,
        destination
      })).toBe(0)
    })

    it('takes the best relay of the player\'s own city at either end', async () => {
      const levels: Record<string, number> = {
        own: 3,
        foreign: 9
      }
      bindRepository({
        guild: { getMembership: async () => membership({ guild_code: GuildCode.HAULERS }) },
        cell: {
          getCell: async ({ coordinates }: { coordinates: { x: number } }) => {
            if (coordinates.x === 1) {
              return { id: 'cell-origin' }
            }
            throw new Error('no cell')
          },
        },
        city: {
          searchByCell: async () => ({
            id: 'own',
            isOwnedBy: (player_id: string) => player_id === 'p1'
          })
        },
        building: { getLevel: async ({ city_id }: { city_id: string }) => levels[city_id] },
      })

      expect(await port.relayLevel({
        player_id: 'p1',
        origin,
        destination
      })).toBe(3)
      expect(await port.relayLevel({
        player_id: 'p2',
        origin,
        destination
      })).toBe(0)
    })
  })

  it('speeds an assisted build by the idle engineers in the city, own and reinforcements, up to the cap', async () => {
    const troop = (code: TroopCode, count: number, movement_id: string | null = null) => ({
      code,
      count,
      movement_id
    })
    const bind = (own: unknown[], foreign: unknown[]) => bindRepository({
      city: {
        get: async () => ({
          id: 'c1',
          cell_id: 'cell-1',
          player_id: 'p1'
        })
      },
      troop: {
        listInCell: async () => own,
        listReinforcementsInCell: async () => foreign,
      },
    })

    bind([ troop(TroopCode.BUILDERS_ENGINEER, 2), troop(TroopCode.BUILDERS_ENGINEER, 5, 'm1'), troop(TroopCode.EXPLORER, 9) ], [ troop(TroopCode.BUILDERS_ENGINEER, 1) ])
    expect(await port.engineerSpeed({ city_id: 'c1' })).toBeCloseTo(1 + 3 * ENGINEER_SPEED_EACH)

    bind([ troop(TroopCode.BUILDERS_ENGINEER, 1_000) ], [])
    expect(await port.engineerSpeed({ city_id: 'c1' })).toBe(1 + ENGINEER_SPEED_CAP)
  })

  it('lists the raised exclusives of a city', async () => {
    bindRepository({ guild: { listRaisedCodes: async () => [ BuildingCode.SCHOLARS_LIBRARY ] } })

    expect(await port.raisedCodes({ city_id: 'c1' })).toEqual([ BuildingCode.SCHOLARS_LIBRARY ])
  })
})
