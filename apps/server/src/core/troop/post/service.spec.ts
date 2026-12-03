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

describe('FieldPostService (slice 068)', () => {
  const post = (overrides: Partial<FieldPost> = {}): FieldPost => FieldPostService.create({
    id: 'post',
    player_id: 'me',
    cell_id: 'cell',
    coordinates: {
      x: 4,
      y: 4,
    },
    at: 1_000,
    ...overrides,
  })
  const resume = {
    action: 'transport' as never,
    destination: {
      x: 9,
      y: 9,
    },
    combat_strategy: null,
    site_id: null,
    site_stance: null,
    origin: {
      x: 0,
      y: 0,
    },
  }

  it('makes a halt post that holds, with its cargo and order, for 24 h', () => {
    const created = FieldPostService.create({
      id: 'post',
      player_id: 'me',
      cell_id: 'cell',
      coordinates: {
        x: 4,
        y: 4,
      },
      at: 1_000,
      cargo: {
        ...EMPTY,
        plastic: 30,
      },
      resume,
    })
    expect(created).toMatchObject({
      kind: 'halt',
      stance: 'hold',
      cargo: {
        plastic: 30,
      },
      resume,
      expires_at: 1_000 + FIELD_POST_MAX_STAY_MS,
    })
  })

  it('merges: cargo added, reconnaissance kept only when both are, the order kept only when the same, stay reset', () => {
    const scouting = post({
      kind: 'reconnaissance',
      resume: null,
    })
    expect(FieldPostService.merge(scouting, {
      kind: 'reconnaissance',
      cargo: EMPTY,
      resume: null,
      at: 5_000,
    })).toMatchObject({
      kind: 'reconnaissance',
      expires_at: 5_000 + FIELD_POST_MAX_STAY_MS,
    })
    const halted = post({
      resume,
      cargo: {
        ...EMPTY,
        water: 5,
      },
    })
    const same = FieldPostService.merge(halted, {
      kind: 'halt',
      cargo: {
        ...EMPTY,
        water: 7,
      },
      resume,
      at: 2_000,
    })
    expect(same.resume).toEqual(resume)
    expect(same.cargo.water).toBe(12)
    expect(FieldPostService.merge(halted, {
      kind: 'halt',
      cargo: EMPTY,
      resume: {
        ...resume,
        destination: {
          x: 1,
          y: 1,
        },
      },
      at: 2_000,
    }).resume).toBeNull()
  })

  it('loots carried goods at 100 % up to the capacity, plastic → mushroom → plasma → water', () => {
    expect(FieldPostService.lootCargo({
      plastic: 50,
      mushroom: 40,
      plasma: 30,
      water: 20,
    }, 100)).toEqual({
      loot: {
        plastic: 50,
        mushroom: 40,
        plasma: 10,
        water: 0,
      },
      left: {
        plastic: 0,
        mushroom: 0,
        plasma: 20,
        water: 20,
      },
    })
  })

  it('switches between hold and ambush, the strategy only in ambush', () => {
    const ambush = FieldPostService.withStance(post(), 'ambush', 'hold_the_line' as never)
    expect(ambush).toMatchObject({
      stance: 'ambush',
      combat_strategy: 'hold_the_line',
    })
    expect(FieldPostService.withStance(ambush, 'hold', null)).toMatchObject({
      stance: 'hold',
      combat_strategy: null,
    })
  })

  it('hides an ambush below Détection 3 except on the viewer\'s or an ally\'s territory', () => {
    expect(FieldPostService.isShownTo({ stance: 'ambush' }, {
      detection: 2,
      on_viewer_territory: false,
    })).toBe(false)
    expect(FieldPostService.isShownTo({ stance: 'ambush' }, {
      detection: 3,
      on_viewer_territory: false,
    })).toBe(true)
    expect(FieldPostService.isShownTo({ stance: 'ambush' }, {
      detection: 0,
      on_viewer_territory: true,
    })).toBe(true)
    expect(FieldPostService.isShownTo({ stance: 'hold' }, {
      detection: 0,
      on_viewer_territory: false,
    })).toBe(true)
  })

  it('sees 1 cell around with a scout, only its own cell without', () => {
    expect(FieldPostService.visionRadius([
      {
        code: TroopCode.EXPLORER,
        count: 1,
      },
      {
        code: TroopCode.LEGIONNAIRE,
        count: 9,
      },
    ])).toBe(1)
    expect(FieldPostService.visionRadius([
      {
        code: TroopCode.LEGIONNAIRE,
        count: 9,
      },
    ])).toBe(0)
  })
})
