import {
  cellState,
  outpostMappedRadius,
  scoutRevealRadius,
  settlementVisionRadius,
} from '#core/world/fog/constant'
import {
  cellIndexOf,
  coordinatesOfIndex,
  isInWorld,
  MAP_BITMAP_BYTES,
  MapKnowledge,
} from '#core/world/fog/knowledge'
import { visibleStretches } from '#core/world/fog/sighting'
import {
  discCells,
  VisionService,
} from '#core/world/fog/vision'
import { WORLD_SIZE } from '#core/world/constant/size'

/** Fog values (slice 064 §2–§3, §7). */
describe('fog values (slice 064)', () => {
  describe('MapKnowledge', () => {
    it('orders bits as the world cell cache: index (y − 1) × 400 + (x − 1), least significant bit first', () => {
      expect(MAP_BITMAP_BYTES).toBe(20_000)
      expect(cellIndexOf({
        x: 1,
        y: 1,
      })).toBe(0)
      expect(cellIndexOf({
        x: 3,
        y: 2,
      })).toBe(WORLD_SIZE + 2)
      expect(coordinatesOfIndex(WORLD_SIZE + 2)).toEqual({
        x: 3,
        y: 2,
      })
      const bytes = MapKnowledge.fromIndices([
        0,
        9,
      ]).toBytes()
      expect(bytes[0]).toBe(0b1)
      expect(bytes[1]).toBe(0b10)
      expect(isInWorld({
        x: 0,
        y: 3,
      })).toBe(false)
      expect(isInWorld({
        x: 400,
        y: 400,
      })).toBe(true)
    })

    it('reveal returns only the bits newly set; union and count', () => {
      const {
        knowledge, newly,
      } = MapKnowledge.empty().reveal([
        5,
        6,
        5,
      ])
      expect(newly).toEqual([
        5,
        6,
      ])
      expect(knowledge.reveal([
        6,
        7,
      ]).newly).toEqual([ 7 ])
      const union = knowledge.union(MapKnowledge.fromIndices([
        7,
        8,
      ]))
      expect(union.count()).toBe(4)
      expect([ ...union.indices() ]).toEqual([
        5,
        6,
        7,
        8,
      ])
      expect(MapKnowledge.fromBytes(union.toBytes()).has(coordinatesOfIndex(8))).toBe(true)
    })
  })

  describe('radii', () => {
    it('city 3, outpost 2, +1 each from Détection 4; a new outpost maps 2, or 3 with Détection 4', () => {
      expect(settlementVisionRadius('city', 0)).toBe(3)
      expect(settlementVisionRadius('outpost', 3)).toBe(2)
      expect(settlementVisionRadius('city', 4)).toBe(4)
      expect(settlementVisionRadius('outpost', 6)).toBe(3)
      expect(outpostMappedRadius(0)).toBe(2)
      expect(outpostMappedRadius(4)).toBe(3)
    })

    it('scout reveal radius: 0 without a scout, 1, then 2 from Espionnage 3 and 3 from Espionnage 6', () => {
      expect(scoutRevealRadius({
        has_scout: false,
        espionage_level: 6,
      })).toBe(0)
      expect(scoutRevealRadius({
        has_scout: true,
        espionage_level: 2,
      })).toBe(1)
      expect(scoutRevealRadius({
        has_scout: true,
        espionage_level: 3,
      })).toBe(2)
      expect(scoutRevealRadius({
        has_scout: true,
        espionage_level: 6,
      })).toBe(3)
    })

    it('three cell states', () => {
      expect(cellState({
        known: false,
        in_view: true,
      })).toBe('unknown')
      expect(cellState({
        known: true,
        in_view: false,
      })).toBe('mapped')
      expect(cellState({
        known: true,
        in_view: true,
      })).toBe('in_view')
    })
  })

  describe('vision', () => {
    it('Manhattan discs centre first, clipped to the world', () => {
      expect(discCells({
        x: 10,
        y: 10,
      }, 4)).toHaveLength(41)
      expect(discCells({
        x: 10,
        y: 10,
      }, 0)).toEqual([
        {
          x: 10,
          y: 10,
        },
      ])
      expect(discCells({
        x: 1,
        y: 1,
      }, 1)).toHaveLength(3)
    })

    it('unions every source\'s disc (allies included)', () => {
      const vision = VisionService.cells([
        {
          kind: 'city',
          x: 10,
          y: 10,
          radius: 3,
          owner_player_id: 'me',
        },
        {
          kind: 'reconnaissance',
          x: 30,
          y: 30,
          radius: 1,
          owner_player_id: 'ally',
        },
      ])
      expect(vision.count()).toBe(25 + 5)
      expect(vision.has({
        x: 31,
        y: 30,
      })).toBe(true)
      expect(vision.has({
        x: 32,
        y: 30,
      })).toBe(false)
    })
  })

  describe('visibleStretches', () => {
    const cells = Array.from({ length: 10 }, (_, index) => ({
      x: index + 1,
      y: 1,
    }))
    // Equal step costs: one cell per 100 ms between 0 and 900 ms.
    const cumulative = cells.map((_, index) => index * 10)

    it('times the visible run by cumulative step cost and keeps nothing outside it', () => {
      const stretches = visibleStretches({
        cells,
        cumulative,
        started_at: 0,
        arrive_at: 900,
        inView: cell => cell.x >= 4 && cell.x <= 6,
        now: 0,
        lookahead_ms: 10_000,
      })
      expect(stretches).toEqual([
        {
          points: [
            [
              4,
              1,
            ],
            [
              5,
              1,
            ],
            [
              6,
              1,
            ],
          ],
          enter_at: 300,
          exit_at: 600,
        },
      ])
    })

    it('weights expensive steps', () => {
      const [ stretch ] = visibleStretches({
        cells,
        cumulative: [
          0,
          80,
          82,
          84,
          86,
          88,
          90,
          92,
          94,
          96,
        ],
        started_at: 0,
        arrive_at: 960,
        inView: cell => cell.x === 2,
        now: 0,
        lookahead_ms: 10_000,
      })
      expect(stretch.enter_at).toBe(800)
      expect(stretch.exit_at).toBe(820)
    })

    it('drops stretches already passed or beyond the lookahead; the destination run lasts until arrival', () => {
      const inView = (cell: { x: number }) => cell.x === 2 || cell.x === 10
      expect(visibleStretches({
        cells,
        cumulative,
        started_at: 0,
        arrive_at: 900,
        inView,
        now: 500,
        lookahead_ms: 100,
      })).toEqual([])
      expect(visibleStretches({
        cells,
        cumulative,
        started_at: 0,
        arrive_at: 900,
        inView,
        now: 850,
        lookahead_ms: 100,
      })).toEqual([
        {
          points: [
            [
              10,
              1,
            ],
          ],
          enter_at: 900,
          exit_at: 900,
        },
      ])
    })
  })
})
