import assert from 'assert'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { Factory } from '#adapter/factory'
import type {
  FogPort,
  ViewerKnowledge,
} from '#app/port/fog'
import type { MapSighting } from '#app/port/repository/map-knowledge'
import {
  encodeTerritoryRows,
  visibleTerritoryAt,
  WorldTerritoryQuery,
} from '#app/query/world/territory'
import { TerritoryWorld } from '#app/test-support/territory-world'
import { OutpostType } from '#core/outpost/constant/type'
import {
  cellIndexOf,
  MapKnowledge,
} from '#core/world/fog/knowledge'
import { WorldError } from '#core/world/error'
import type { Coordinates } from '#core/world/value/coordinates'

const at = (x: number, y: number): Coordinates => ({
  x,
  y,
})

const bounds = {
  min_x: 1,
  max_x: 40,
  min_y: 1,
  max_y: 40,
}

describe('territory queries (slice 065)', () => {
  let world: TerritoryWorld

  /** Binds a fog where the viewer sees `in_view` and holds `sightings`; `null` vision ignores the fog. */
  const bindFog = ({
    member_ids = [],
    in_view = null,
    sightings = [],
  }: { member_ids?: string[], in_view?: Coordinates[] | null, sightings?: MapSighting[] }) => {
    const vision = in_view === null ? null : MapKnowledge.fromIndices(in_view.map(cellIndexOf))
    Factory.setFogPort({
      viewer: async (player_id: string) => ({
        player_id,
        member_ids: [
          player_id,
          ...member_ids,
        ],
        knowledge: vision === null ? null : MapKnowledge.fromIndices(Array.from({ length: 40 * 40 }, (_, index) => cellIndexOf(at(index % 40 + 1, Math.floor(index / 40) + 1)))),
        vision,
        sightings: async () => sightings,
      }) as unknown as ViewerKnowledge,
    } as unknown as FogPort)
  }

  const found = async (id: string, player_id: string, seat: Coordinates, kind: 'city' | 'outpost' = 'city') => {
    if (kind === 'city') {
      world.addCity(id, player_id, seat, 1)
    } else {
      world.addOutpost(id, player_id, seat, {
        type: OutpostType.PERMANENT,
        claimed_since: 1,
      })
    }
    await Factory.getTerritoryPort().onSettlementChanged({
      cell: { coordinates: seat },
      kind,
      at: 1,
    })
  }

  const territory = (player_id: string) => new WorldTerritoryQuery().run({
    player_id,
    ...bounds,
  })

  beforeEach(async () => {
    world = new TerritoryWorld().install()
    world.addPlayer('p1')
    world.addPlayer('p2')
    world.addPlayer('bot', { system_controlled: true })
    await found('c1', 'p1', at(10, 10))
    await found('c2', 'p2', at(30, 30))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('encodes runs of one owner per row, bottom to top, left to right', () => {
    expect(encodeTerritoryRows([
      {
        x: 3,
        y: 2,
        owner_index: 0,
      },
      {
        x: 1,
        y: 1,
        owner_index: 0,
      },
      {
        x: 2,
        y: 1,
        owner_index: 0,
      },
      {
        x: 3,
        y: 1,
        owner_index: 1,
      },
      {
        x: 5,
        y: 1,
        owner_index: 1,
      },
    ])).toEqual([
      [
        1,
        1,
        2,
        0,
      ],
      [
        1,
        3,
        3,
        1,
      ],
      [
        1,
        5,
        5,
        1,
      ],
      [
        2,
        3,
        3,
        0,
      ],
    ])
  })

  it('returns every claimed cell with the owner relations when the fog is off', async () => {
    bindFog({})
    const response = await territory('p1')

    expect(response.owners).toEqual([
      {
        player_id: 'p1',
        name: 'name-p1',
        alliance_tag: null,
        faction_code: world.players.get('p1')?.faction_code,
        relation: 'mine',
      },
      expect.objectContaining({
        player_id: 'p2',
        relation: 'faction',
      }),
    ])
    // A diamond of 3: 7 rows of 1, 3, 5, 7, 5, 3, 1 cells.
    const mine = response.rows.filter(row => row[3] === 0)
    expect(mine).toHaveLength(7)
    expect(mine[3]).toEqual([
      10,
      7,
      13,
      0,
    ])
    expect(mine.reduce((sum, row) => sum + row[2] - row[1] + 1, 0)).toBe(25)
  })

  it('names a system owner as such', async () => {
    bindFog({})
    await found('cb', 'bot', at(20, 20))
    const response = await territory('p1')
    expect(response.owners.find(owner => owner.player_id === 'bot')?.relation).toBe('system')
  })

  it('refuses invalid bounds', async () => {
    bindFog({})
    await assert.rejects(() => new WorldTerritoryQuery().run({
      player_id: 'p1',
      min_x: 0,
      max_x: 10,
      min_y: 1,
      max_y: 10,
    }), new RegExp(WorldError.INVALID_BOUNDS))
  })

  it('shows the territory of a settlement out of view only through a sighting of it, with the owner it was seen with', async () => {
    bindFog({ in_view: [] })
    let response = await territory('p1')
    expect(response.owners.map(owner => owner.player_id)).toEqual([ 'p1' ])

    bindFog({
      in_view: [],
      sightings: [
        {
          player_id: 'p1',
          coordinates: at(30, 30),
          kind: 'city',
          settlement_id: 'c2',
          owner_player_id: 'bot',
          city_name: 'Ville c2',
          city_size: null,
          outpost_type: null,
          seen_at: 1,
        },
      ],
    })
    response = await territory('p1')
    expect(response.owners.map(owner => owner.player_id)).toEqual([
      'p1',
      'bot',
    ])
    expect(response.rows.filter(row => row[3] === 1)).toHaveLength(7)
  })

  it('shows the live owner when the seat is in view, and an ally territory always', async () => {
    bindFog({ in_view: [ at(30, 30) ] })
    expect((await territory('p1')).owners.map(owner => owner.player_id)).toEqual([
      'p1',
      'p2',
    ])

    world.ally('a', [
      'p1',
      'p2',
    ])
    world.tags.set('p1', 'AAA')
    world.tags.set('p2', 'AAA')
    bindFog({
      member_ids: [ 'p2' ],
      in_view: [],
    })
    const owners = (await territory('p1')).owners
    expect(owners.find(owner => owner.player_id === 'p2')).toMatchObject({
      relation: 'ally',
      alliance_tag: 'AAA',
    })
  })

  it('hides the territory of others under mist, never the viewer own', async () => {
    bindFog({})
    for (let x = 1; x <= 40; x++) {
      for (let y = 1; y <= 40; y++) {
        world.misted.add(`${x}:${y}`)
      }
    }
    const response = await territory('p1')
    expect(response.owners.map(owner => owner.player_id)).toEqual([ 'p1' ])
  })

  it('answers the visible owner per cell for the cell drawer and the estimate', async () => {
    bindFog({})
    const owners = await visibleTerritoryAt({
      viewer_id: 'p2',
      cells: [
        at(10, 10),
        at(20, 20),
        at(31, 30),
      ],
    })
    expect([ ...owners.keys() ]).toEqual([
      '10:10',
      '31:30',
    ])
    expect(owners.get('10:10')?.relation).toBe('faction')
    expect(owners.get('31:30')?.relation).toBe('mine')
  })
})
