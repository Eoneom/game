import { Factory } from '#adapter/factory'
import { withGuildInfo } from '#app/query/guild/exclusive-info'
import type { GuildPort } from '#app/port/guild'
import {
  exclusiveText,
  guildName,
} from '#content/guilds/index'
import { BuildingCode } from '#core/building/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { GuildCode } from '#core/guild/constant/code'

/** Slice 056 §6 catalogue dressing, read through `app/` since slice 073. */
describe('withGuildInfo', () => {
  const membershipOf = vi.fn()
  const entries = [
    {
      code: BuildingCode.MUSHROOM_FARM,
      level: 1
    },
    {
      code: BuildingCode.BUILDERS_WORKSHOP,
      level: 0
    },
    {
      code: BuildingCode.SCHOLARS_LIBRARY,
      level: 2
    },
  ]

  beforeEach(() => {
    membershipOf.mockReset()
    vi.spyOn(Factory, 'getGuildPort').mockReturnValue({ membershipOf } as unknown as GuildPort)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('leaves a catalogue without exclusives as it is, without reading the membership', async () => {
    const regular = [ entries[0] ]

    expect(await withGuildInfo({
      player_id: 'p1',
      kind: 'building',
      entries: regular
    })).toBe(regular)
    expect(membershipOf).not.toHaveBeenCalled()
  })

  it('leaves the entries as they are when the player has no faction membership', async () => {
    membershipOf.mockResolvedValue(null)

    expect(await withGuildInfo({
      player_id: 'p1',
      kind: 'building',
      entries
    })).toBe(entries)
  })

  it('names each exclusive in the viewer faction and marks the other guilds dormant', async () => {
    membershipOf.mockResolvedValue({
      faction_code: FactionCode.THE_CONFEDERATION,
      guild_code: GuildCode.BUILDERS
    })

    const result = await withGuildInfo({
      player_id: 'p1',
      kind: 'building',
      entries
    })

    expect(membershipOf).toHaveBeenCalledWith({ player_id: 'p1' })
    expect(result[0]).toEqual(entries[0])
    const text = (code: string) => exclusiveText(FactionCode.THE_CONFEDERATION, code)
    expect(result[1]).toEqual({
      ...entries[1],
      guild: {
        guild_code: GuildCode.BUILDERS,
        guild_name: guildName(FactionCode.THE_CONFEDERATION, GuildCode.BUILDERS),
        name: text(BuildingCode.BUILDERS_WORKSHOP)?.name ?? BuildingCode.BUILDERS_WORKSHOP,
        description: text(BuildingCode.BUILDERS_WORKSHOP)?.description ?? '',
        dormant: false,
      },
    })
    expect(result[2]).toMatchObject({
      guild: {
        guild_code: GuildCode.SCHOLARS,
        dormant: true
      }
    })
  })
})
