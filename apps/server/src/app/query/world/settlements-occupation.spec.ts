import assert from 'node:assert/strict'
import { Factory } from '#adapter/factory'
import { NeutralOccupationPort } from '#app/test-support/neutral/occupation'
import type { Repository } from '#app/port/repository/generic'
import {
  type DescribedSettlements,
  markOccupations,
} from '#app/query/world/settlements'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'

const owner = {
  player_id: 'owner',
  owner_name: 'Owner',
  faction_code: FactionCode.THE_SYMBIOSIS,
  alliance_tag: null,
  relation: 'enemy' as const,
  seen_at: null,
  stale: false,
}

const described = (): DescribedSettlements => ({
  viewer: {
    player_id: 'viewer',
    faction_code: FactionCode.THE_CONFEDERATION,
    alliance_id: 'a1',
  },
  cities: [
    {
      ...owner,
      id: 'c1',
      name: 'Cendrelune',
      size: 2,
      coordinates: { x: 1, y: 1 },
    },
    {
      ...owner,
      id: 'c2',
      name: 'Rivebrune',
      size: 1,
      coordinates: { x: 5, y: 5 },
      seen_at: 10,
      stale: true,
    },
  ],
  outposts: [
    {
      ...owner,
      id: 'o1',
      type: OutpostType.PERMANENT,
      coordinates: { x: 3, y: 3 },
    },
  ],
})

const repository = {
  player: {
    listByIds: async () => [ {
      id: 'occupier',
      name: 'Occupier',
      faction_code: FactionCode.THE_CONFEDERATION,
      system_controlled: false,
    } ],
  },
  alliance: { listTagsByPlayerIds: async () => [ { player_id: 'occupier', alliance_id: 'a1', tag: 'TAG' } ] },
} as unknown as Repository

describe('map markers of occupied places (slice 070 §11)', () => {
  afterEach(() => {
    Factory.setOccupationPort(new NeutralOccupationPort())
  })

  it('leaves the markers as they are without any occupation or répit', async () => {
    const before = described()
    assert.deepEqual(await markOccupations({ repository, described: before, at: 0 }), before)
  })

  it('names the occupier with their relation to the viewer and carries the répit, live markers only', async () => {
    const port = new NeutralOccupationPort()
    let asked: unknown = null
    port.mapMarks = async ({ places }) => {
      asked = places
      return [
        { kind: 'city', id: 'c1', occupier_player_id: 'occupier', immune_until: null },
        { kind: 'outpost', id: 'o1', occupier_player_id: null, immune_until: 5_000 },
      ]
    }
    Factory.setOccupationPort(port)

    const result = await markOccupations({ repository, described: described(), at: 0 })

    // The snapshot (c2) is not asked: what was seen then is all it shows.
    assert.deepEqual(asked, [
      { kind: 'city', id: 'c1' },
      { kind: 'outpost', id: 'o1' },
    ])
    assert.deepEqual(result.cities[0].occupation, {
      occupier_id: 'occupier',
      occupier_name: 'Occupier',
      relation: 'ally',
    })
    assert.equal(result.cities[1].occupation, undefined)
    assert.equal(result.outposts[0].occupation, null)
    assert.equal(result.outposts[0].occupation_immune_until, 5_000)
  })
})
