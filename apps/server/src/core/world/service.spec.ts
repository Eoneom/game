import { WorldService } from '#core/world/service'
import { WORLD_SIZE } from '#core/world/constant/size'

describe('WorldService', () => {
  describe('getDistance', () => {
    it('returns 0 when origin and destination are equal', () => {
      const c = {
        x: 1,
        y: 1
      }
      expect(WorldService.getDistance({
        origin: c,
        destination: c
      })).toBe(0)
    })

    it('counts 2 500 per orthogonal step', () => {
      expect(WorldService.getDistance({
        origin: {
          x: 1,
          y: 1
        },
        destination: {
          x: 11,
          y: 1
        }
      })).toBe(25000)
    })

    it('counts 2 500 × 1.414 per diagonal step (octile distance)', () => {
      expect(WorldService.getDistance({
        origin: {
          x: 1,
          y: 1
        },
        destination: {
          x: 5,
          y: 3
        }
      })).toBe(Math.round((4 + 0.414 * 2) * 2500))
    })

    it('is symmetric', () => {
      const a = {
        x: 3,
        y: 5
      }
      const b = {
        x: 47,
        y: 22
      }
      expect(WorldService.getDistance({
        origin: a,
        destination: b
      })).toBe(WorldService.getDistance({
        origin: b,
        destination: a
      }))
    })
  })

  describe('getRandomCoordinates', () => {
    it('stays within the world', () => {
      for (let index = 0; index < 50; index += 1) {
        const {
          x,
          y,
        } = WorldService.getRandomCoordinates()
        expect(x).toBeGreaterThanOrEqual(1)
        expect(y).toBeGreaterThanOrEqual(1)
        expect(x).toBeLessThanOrEqual(WORLD_SIZE)
        expect(y).toBeLessThanOrEqual(WORLD_SIZE)
      }
    })
  })
})
