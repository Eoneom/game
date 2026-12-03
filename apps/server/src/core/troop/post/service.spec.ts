import { TroopCode } from '#core/troop/constant/code'
import { FIELD_POST_MAX_STAY_MS } from '#core/troop/post/constant'
import type { FieldPost } from '#core/troop/post/entity'
import { FieldPostService } from '#core/troop/post/service'

const EMPTY = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/** Field post rules (slices 064 / 068). */
describe('FieldPostService (slice 064)', () => {
  const scouts = [
    {
      code: TroopCode.EXPLORER,
      count: 2,
    },
  ]

  it('lets a scout-only human party without cargo stay on an empty field cell', () => {
    const base = {
      troops: scouts,
      cargo: EMPTY,
      system_controlled: false,
      cell_has_settlement: false,
      cell_has_foreign_troops: false,
    }
    expect(FieldPostService.canStay(base)).toBe(true)
    expect(FieldPostService.canStay({
      ...base,
      troops: [
        ...scouts,
        {
          code: TroopCode.LEGIONNAIRE,
          count: 1,
        },
      ],
    })).toBe(false)
    expect(FieldPostService.canStay({
      ...base,
      cargo: {
        ...EMPTY,
        water: 1,
      },
    })).toBe(false)
    expect(FieldPostService.canStay({
      ...base,
      system_controlled: true,
    })).toBe(false)
    expect(FieldPostService.canStay({
      ...base,
      cell_has_settlement: true,
    })).toBe(false)
    expect(FieldPostService.canStay({
      ...base,
      cell_has_foreign_troops: true,
    })).toBe(false)
  })

  it('ignores dead stacks and tells Ombre-only stacks', () => {
    expect(FieldPostService.isScoutOnly([
      ...scouts,
      {
        code: TroopCode.LEGIONNAIRE,
        count: 0,
      },
    ])).toBe(true)
    expect(FieldPostService.isShadeOnly([
      {
        code: TroopCode.SHADOWS_SHADE,
        count: 3,
      },
    ])).toBe(true)
    expect(FieldPostService.isShadeOnly([
      {
        code: TroopCode.SHADOWS_SHADE,
        count: 3,
      },
      ...scouts,
    ])).toBe(false)
    expect(FieldPostService.visionRadius(scouts)).toBe(1)
    expect(FieldPostService.visionRadius([])).toBe(0)
  })

  it('stays 24 h and « Prolonger » resets from now', () => {
    expect(FieldPostService.expiresAt(1_000)).toBe(1_000 + FIELD_POST_MAX_STAY_MS)
    const post = {
      expires_at: 5_000,
    } as FieldPost
    expect(FieldPostService.extend(post, 9_000).expires_at).toBe(9_000 + FIELD_POST_MAX_STAY_MS)
  })

  it('picks the nearest own city, else the nearest outpost', () => {
    const near = {
      id: 'near',
      coordinates: {
        x: 5,
        y: 5,
      },
    }
    const far = {
      id: 'far',
      coordinates: {
        x: 30,
        y: 30,
      },
    }
    const outpost = {
      id: 'outpost',
      coordinates: {
        x: 10,
        y: 10,
      },
    }
    expect(FieldPostService.nearestHome({
      from: {
        x: 9,
        y: 9,
      },
      cities: [
        far,
        near,
      ],
      outposts: [ outpost ],
    })?.id).toBe('near')
    expect(FieldPostService.nearestHome({
      from: {
        x: 9,
        y: 9,
      },
      cities: [],
      outposts: [ outpost ],
    })?.id).toBe('outpost')
    expect(FieldPostService.nearestHome({
      from: {
        x: 9,
        y: 9,
      },
      cities: [],
      outposts: [],
    })).toBeNull()
  })
})
