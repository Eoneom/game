import type { MockInstance } from 'vitest'
import { gunzipSync } from 'zlib'
import {
  NextFunction, Request, Response
} from 'express'
import { FactionCode } from '#core/faction/constant/code'
import { OutpostType } from '#core/outpost/constant/type'
import { WorldError } from '#core/world/error'
import { WorldExplorationQuery } from '#query/world/exploration'
import { WorldIntelQuery } from '#query/world/intel'
import { WorldMarkersQuery } from '#query/world/markers'
import { WorldTargetsQuery } from '#query/world/targets'
import { WorldTerrainQuery } from '#query/world/terrain'
import { worldExplorationHandler } from './exploration'
import { worldIntelHandler } from './intel'
import { worldMarkersHandler } from './markers'
import { worldTargetsHandler } from './targets'
import {
  resetTerrainCache,
  worldTerrainHandler,
} from './terrain'
import { worldWreckageHandler } from './wreckage'
import { WorldWreckageQuery } from '#query/world/wreckage'

type MockRes = {
  status: MockInstance
  json: MockInstance
  setHeader: MockInstance
  end: MockInstance
  locals: Record<string, unknown>
}

/** `GET /world/{terrain,exploration,markers,targets,intel}` handlers (slice 044). */
describe('world map handlers', () => {
  let req: Partial<Request>
  let res: MockRes
  let next: MockInstance

  beforeEach(() => {
    req = { query: {} }
    res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      setHeader: vi.fn().mockReturnThis(),
      end: vi.fn().mockReturnThis(),
      locals: { player_id: 'p1' }
    }
    next = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const call = (handler: (req: Request, res: Response, next: NextFunction) => unknown) => handler(req as Request, res as unknown as Response, next as unknown as NextFunction)

  describe('terrain (slices 055 / 064)', () => {
    const terrain = {
      size: 400,
      seed: 42,
      generator_version: 1,
      road_revision: 0,
      terrain: 'AAEC',
      altitude: 'SEhI',
      features: 'AAQA',
      terrain_ids: [],
      unknown_index: 255,
    }
    const body = (end: MockInstance) => JSON.parse(String(end.mock.calls[0][0]))
    let load: MockInstance

    const answer = (key: string) => {
      load = vi.fn().mockResolvedValue(terrain)
      vi.spyOn(WorldTerrainQuery.prototype, 'run').mockResolvedValue({
        key,
        load,
      } as never)
    }

    beforeEach(() => {
      resetTerrainCache()
      answer('42:1:0:k1')
    })

    it('answers gzip with an ETag on the world and knowledge keys, private and revalidated', async () => {
      req = {
        query: {},
        headers: { 'accept-encoding': 'gzip, br' },
      }

      await call(worldTerrainHandler)

      expect(WorldTerrainQuery.prototype.run).toHaveBeenCalledWith({ player_id: 'p1' })
      expect(res.setHeader).toHaveBeenCalledWith('ETag', '"42:1:0:k1"')
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-cache')
      expect(res.setHeader).toHaveBeenCalledWith('Content-Encoding', 'gzip')
      const sent = res.end.mock.calls[0][0] as Buffer
      expect(JSON.parse(gunzipSync(sent).toString())).toEqual({
        status: 'ok',
        data: terrain,
      })
    })

    it('answers plain JSON without gzip and encodes a knowledge key once', async () => {
      req = {
        query: {},
        headers: {},
      }

      await call(worldTerrainHandler)
      await call(worldTerrainHandler)

      expect(res.setHeader).not.toHaveBeenCalledWith('Content-Encoding', 'gzip')
      expect(body(res.end).data.seed).toBe(42)
      expect(load).toHaveBeenCalledTimes(1)
    })

    it('changes its ETag when the knowledge changes (a reveal, an alliance)', async () => {
      answer('42:1:0:k2')
      req = {
        query: {},
        headers: { 'if-none-match': '"42:1:0:k1"' },
      }

      await call(worldTerrainHandler)

      expect(res.setHeader).toHaveBeenCalledWith('ETag', '"42:1:0:k2"')
      expect(res.status).not.toHaveBeenCalledWith(304)
    })

    it('answers 304 when the ETag matches, without building the document', async () => {
      req = {
        query: {},
        headers: { 'if-none-match': '"42:1:0:k1"' },
      }

      await call(worldTerrainHandler)

      expect(res.status).toHaveBeenCalledWith(304)
      expect(load).not.toHaveBeenCalled()
    })
  })

  it('wreckage: answers the authenticated player\'s known wreckage (slice 048)', async () => {
    const data = {
      cells: [
        {
          x: 3,
          y: 4,
          wreckage: {
            plastic: 100,
            mushroom: 0,
            plasma: 0
          },
          seen_at: 1_000,
          source: 'spy' as const,
          visible: false,
          world_event_id: null,
        } 
      ]
    }
    vi.spyOn(WorldWreckageQuery.prototype, 'run').mockResolvedValue(data)

    await call(worldWreckageHandler)

    expect(WorldWreckageQuery.prototype.run).toHaveBeenCalledWith({ player_id: 'p1' })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data
    })
  })

  it('exploration: runs for the authenticated player', async () => {
    vi.spyOn(WorldExplorationQuery.prototype, 'run').mockResolvedValue({
      cells: [
        [
          1,
          2,
          1.1,
          0.9,
          1
        ]
      ]
    })

    await call(worldExplorationHandler)

    expect(WorldExplorationQuery.prototype.run).toHaveBeenCalledWith({ player_id: 'p1' })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        cells: [
          [
            1,
            2,
            1.1,
            0.9,
            1
          ]
        ]
      }
    })
  })

  describe('markers', () => {
    it('answers 400 when a bound is missing or not a number', async () => {
      req.query = {
        min_x: '1',
        max_x: 'abc',
        min_y: '1',
        max_y: '5'
      }

      await call(worldMarkersHandler)

      expect(res.status).toHaveBeenCalledWith(400)
      expect(res.json).toHaveBeenCalledWith({
        status: 'nok',
        error_code: WorldError.INVALID_BOUNDS
      })
    })

    it('maps viewer, cities and outposts', async () => {
      req.query = {
        min_x: '1',
        max_x: '100',
        min_y: '1',
        max_y: '100'
      }
      const viewer = {
        player_id: 'p1',
        faction_code: FactionCode.THE_CONFEDERATION,
        alliance_id: null
      }
      const city = {
        id: 'c1',
        name: 'Rivet',
        player_id: 'p2',
        owner_name: 'Bob',
        faction_code: FactionCode.THE_ASH_LITURGY,
        alliance_tag: null,
        relation: 'system' as const,
        size: 2 as const,
        coordinates: {
          x: 3,
          y: 4
        }
      }
      const outpost = {
        id: 'o1',
        player_id: 'p1',
        owner_name: 'Me',
        faction_code: FactionCode.THE_CONFEDERATION,
        alliance_tag: 'ABC',
        relation: 'mine' as const,
        type: OutpostType.TEMPORARY,
        coordinates: {
          x: 5,
          y: 6
        }
      }
      vi.spyOn(WorldMarkersQuery.prototype, 'run').mockResolvedValue({
        viewer,
        cities: [ city ],
        outposts: [ outpost ]
      })

      await call(worldMarkersHandler)

      expect(WorldMarkersQuery.prototype.run).toHaveBeenCalledWith({
        player_id: 'p1',
        min_x: 1,
        max_x: 100,
        min_y: 1,
        max_y: 100
      })
      expect(res.json).toHaveBeenCalledWith({
        status: 'ok',
        data: {
          viewer,
          cities: [ city ],
          outposts: [ outpost ]
        }
      })
    })

    it('hands invalid bounds errors to the error middleware', async () => {
      req.query = {
        min_x: '1',
        max_x: '101',
        min_y: '1',
        max_y: '5'
      }
      const error = new Error(WorldError.INVALID_BOUNDS)
      vi.spyOn(WorldMarkersQuery.prototype, 'run').mockRejectedValue(error)

      await call(worldMarkersHandler)

      expect(next).toHaveBeenCalledWith(error)
    })
  })

  it('targets: runs for the authenticated player', async () => {
    vi.spyOn(WorldTargetsQuery.prototype, 'run').mockResolvedValue({
      radius: 15,
      targets: []
    })

    await call(worldTargetsHandler)

    expect(WorldTargetsQuery.prototype.run).toHaveBeenCalledWith({ player_id: 'p1' })
    expect(res.json).toHaveBeenCalledWith({
      status: 'ok',
      data: {
        radius: 15,
        targets: []
      }
    })
  })

  describe('intel', () => {
    it('answers 400 without coordinates', async () => {
      req.query = { x: '4' }

      await call(worldIntelHandler)

      expect(res.status).toHaveBeenCalledWith(400)
    })

    it('runs for the authenticated player and cell', async () => {
      req.query = {
        x: '4',
        y: '5'
      }
      vi.spyOn(WorldIntelQuery.prototype, 'run').mockResolvedValue({ intel: null })

      await call(worldIntelHandler)

      expect(WorldIntelQuery.prototype.run).toHaveBeenCalledWith({
        player_id: 'p1',
        x: 4,
        y: 5
      })
      expect(res.json).toHaveBeenCalledWith({
        status: 'ok',
        data: { intel: null }
      })
    })
  })
})
