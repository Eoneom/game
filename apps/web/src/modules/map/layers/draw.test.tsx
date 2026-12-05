import React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FactionCode, MovementAction, OutpostType, type WorldMarkerCity, type WorldMarkerOutpost, type WorldSite } from '@eoneom/api-client'

import { MovementsLayer } from '#map/layers/movements'
import { SitesLayer } from '#map/layers/sites'
import { SightingsLayer } from '#map/layers/sightings'
import { MarkersLayer } from '#map/layers/markers'
import { SelectionLayer } from '#map/layers/selection'
import { TerraformLayer } from '#map/layers/terraform'
import type { MapArrow } from '#map/movements'
import type { ScreenMarker } from '#map/markers'
import { mapWindow } from '#map/viewport'

const konva = vi.hoisted(() => ({ shapes: [] as { sceneFunc: (context: unknown) => void }[] }))

vi.mock('react-konva', () => ({
  Layer: ({ children }: { children: React.ReactNode }) => <div data-testid="layer">{children}</div>,
  Group: ({ children }: { children: React.ReactNode }) => <div data-testid="group">{children}</div>,
  Shape: (props: { sceneFunc: (context: unknown) => void }) => {
    konva.shapes.push(props)
    return <div data-testid="shape" />
  },
}))

interface Call {
  name: string
  args: unknown[]
  alpha: unknown
  dash: unknown
}

/** Canvas 2D stand-in: every call with its arguments, the alpha and the dash pattern in force. */
const recordingContext = () => {
  const calls: Call[] = []
  const state: Record<string | symbol, unknown> = { globalAlpha: 1, dash: [] }
  const saved: { alpha: unknown, dash: unknown }[] = []
  const raw = new Proxy(state, {
    get: (target, property) => {
      if (property === 'measureText') return () => ({ width: 24 })
      if (property === 'setLineDash') return (dash: number[]) => { target.dash = dash }
      if (property in target) return target[property]
      return (...args: unknown[]) => {
        if (property === 'save') saved.push({ alpha: target.globalAlpha, dash: target.dash })
        if (property === 'restore') {
          const previous = saved.pop()
          target.globalAlpha = previous?.alpha
          target.dash = previous?.dash
        }
        calls.push({ name: String(property), args, alpha: target.globalAlpha, dash: target.dash })
      }
    },
    set: (target, property, value) => {
      target[property] = value
      return true
    },
  })
  const named = (name: string) => calls.filter(call => call.name === name)
  return { context: { _context: raw }, calls, named, texts: () => named('fillText').map(call => call.args[0]) }
}

/** Draws the latest shape once and returns what it drew. */
const draw = (index = konva.shapes.length - 1) => {
  const recorded = recordingContext()
  konva.shapes[index].sceneFunc(recorded.context)
  return recorded
}

/** Zoom 1 on a 700 px square: 9 rows of cells about 78 px, around (50, 50). */
const VIEW = mapWindow({ center: { x: 50, y: 50 }, zoom: 1, stage: { width: 700, height: 700 } })
const STAGE = { width: 700, height: 700 }

afterEach(() => {
  cleanup()
  konva.shapes.length = 0
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('movements layer', () => {
  const now = Date.now()
  const arrow = (overrides: Partial<MapArrow> = {}): MapArrow => ({
    id: 'm1',
    source: 'own',
    style: MovementAction.ATTACK,
    origin: { x: 48, y: 50 },
    destination: { x: 52, y: 50 },
    departure_at: now - 10_000,
    arrive_at: now + 90_000,
    inBattle: false,
    ...overrides,
  })

  const renderMovements = (props: Partial<React.ComponentProps<typeof MovementsLayer>>) => render(
    <MovementsLayer view={VIEW} stage={STAGE} arrows={[]} rings={[]} showAllEta={false} hoveredId={null} selectedId={null} ownColor="#5dade2" {...props} />
  )

  it('labels every token with its countdown, « Bataille » or « Sur site » when all ETAs are shown', () => {
    renderMovements({
      showAllEta: true,
      arrows: [
        arrow(),
        arrow({ id: 'm2', inBattle: true }),
        arrow({ id: 'm3', style: MovementAction.EXPLORE, onSite: true }),
      ],
    })

    const texts = draw().texts()
    expect(texts).toHaveLength(3)
    expect(texts[0]).toMatch(/^\d{2}:\d{2}(:\d{2})?$/)
    expect(texts.slice(1)).toEqual([ 'Bataille', 'Sur site' ])
  })

  it('labels only the hovered or selected token when ETAs are hidden', () => {
    renderMovements({
      arrows: [ arrow(), arrow({ id: 'm2' }), arrow({ id: 'm3' }) ],
      hoveredId: 'm2',
      selectedId: 'm3',
    })

    expect(draw().texts()).toHaveLength(2)
  })

  it('draws a glyph for every movement action without failing', () => {
    const styles: MapArrow['style'][] = [
      'incoming',
      MovementAction.ATTACK,
      MovementAction.REINFORCE,
      MovementAction.SUPPORT,
      MovementAction.TRANSPORT,
      MovementAction.CARAVAN,
      MovementAction.COLLECT,
      MovementAction.SPY,
      MovementAction.EXPLORE,
      MovementAction.TERRAFORM,
      MovementAction.EXCHANGE,
      MovementAction.BASE,
    ]
    renderMovements({ arrows: styles.map((style, index) => arrow({ id: `m${index}`, style, source: style === 'incoming' ? 'incoming' : 'own' })) })

    const recorded = draw()
    // Each token: its disc and its dark outline, plus a dashed path ahead ending in a dot.
    expect(recorded.named('arc').length).toBeGreaterThanOrEqual(styles.length * 3)
  })

  it('rings an incoming attack in view with its countdown and skips one out of view', () => {
    renderMovements({
      rings: [
        { id: 'r1', destination: { x: 50, y: 50 }, arrive_at: now + 60_000 },
        { id: 'r2', destination: { x: 5, y: 5 }, arrive_at: now + 60_000 },
      ],
    })

    const recorded = draw()
    expect(recorded.texts()).toHaveLength(1)
    expect(recorded.named('arc')).toHaveLength(1)
  })

  it('draws a sighted movement on its live stretch only', () => {
    const owner = { player_id: 'p2', name: 'Autre', faction_code: FactionCode.THE_SYMBIOSIS, alliance_tag: null }
    renderMovements({
      sightings: [
        { id: 's1', owner, relation: 'enemy', stretches: [ { points: [ [ 49, 50 ], [ 51, 50 ] ], enter_at: now - 1000, exit_at: now + 60_000 } ] },
        { id: 's2', owner, relation: 'ally', stretches: [ { points: [ [ 49, 51 ], [ 51, 51 ] ], enter_at: now - 60_000, exit_at: now - 1000 } ] },
        { id: 's3', owner, relation: 'faction', stretches: [ { points: [ [ 49, 52 ], [ 51, 52 ] ], enter_at: now + 60_000, exit_at: now + 120_000 } ] },
      ] as never,
    })

    const recorded = draw()
    // The live stretch draws its dotted line and a token; the future one only its line; the past one nothing.
    expect(recorded.named('arc')).toHaveLength(1)
    expect(recorded.named('stroke').filter(call => (call.dash as number[]).length > 0)).toHaveLength(2)
  })

  it('animates every frame while something moves, and once a second under reduced motion', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const { unmount } = renderMovements({ arrows: [ arrow() ] })
    expect(frames).toHaveLength(1)
    act(() => frames[0](0))
    expect(frames).toHaveLength(2)
    unmount()
    expect(cancelAnimationFrame).toHaveBeenCalled()

    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
    const interval = vi.spyOn(window, 'setInterval')
    renderMovements({ arrows: [ arrow() ] })
    expect(interval).toHaveBeenCalledWith(expect.any(Function), 1000)
    window.matchMedia = originalMatchMedia
  })

  it('does not animate an empty layer', () => {
    const raf = vi.fn()
    vi.stubGlobal('requestAnimationFrame', raf)
    renderMovements({})

    expect(raf).not.toHaveBeenCalled()
    expect(draw().calls.filter(call => call.name === 'fill')).toHaveLength(0)
  })
})

describe('sites layer', () => {
  const site = (overrides: Partial<WorldSite>): WorldSite => ({
    id: 's',
    kind: 'public',
    type: 'bunker',
    name: 'Bunker effondré',
    description: '',
    coordinates: { x: 50, y: 50 },
    tier: 2,
    visits_left: 3,
    visited_by_me: false,
    expires_at: null,
    chain: null,
    relic: null,
    ...overrides,
  } as WorldSite)

  it('skips sites out of view and fades the ones already visited', () => {
    render(<SitesLayer view={VIEW} showPips={false} sites={[
      site({ id: 'a' }),
      site({ id: 'b', coordinates: { x: 51, y: 50 }, visited_by_me: true }),
      site({ id: 'c', coordinates: { x: 5, y: 5 } }),
    ]} />)

    const recorded = draw()
    expect(recorded.named('save')).toHaveLength(2)
    // The square of each site is the first fill after its save.
    const squares = recorded.calls.flatMap((call, index) => call.name === 'save' ? [ recorded.calls.slice(index).find(next => next.name === 'fill') ] : [])
    expect(squares.map(call => call?.alpha)).toEqual([ 1, 0.5 ])
  })

  it('shows the tier as pips only when zoomed in', () => {
    render(<SitesLayer view={VIEW} showPips sites={[ site({ tier: 3 }) ]} />)
    const withPips = draw().named('arc').length
    cleanup()
    konva.shapes.length = 0

    render(<SitesLayer view={VIEW} showPips={false} sites={[ site({ tier: 3 }) ]} />)
    const withoutPips = draw().named('arc').length

    expect(withPips - withoutPips).toBe(3)
  })

  it('outlines private sites twice and rings a surfacing site', () => {
    render(<SitesLayer view={VIEW} showPips={false} sites={[ site({ kind: 'trace', type: 'trace', tier: null }) ]} />)
    const privateOutlines = draw().named('arcTo').length
    cleanup()
    konva.shapes.length = 0

    render(<SitesLayer view={VIEW} showPips={false} sites={[ site({ kind: 'surfacing', type: 'dig', tier: null }) ]} />)
    const surfacing = draw()

    expect(privateOutlines).toBe(8)
    expect(surfacing.named('arcTo')).toHaveLength(4)
    expect(surfacing.named('arc')).toHaveLength(1)
  })

  it('draws an icon for every site type', () => {
    const types = [ 'bunker', 'convoy', 'tower', 'laboratory', 'grove', 'depot', 'ash_altar', 'spring', 'dig', 'trace' ]
    render(<SitesLayer view={VIEW} showPips={false} sites={types.map((type, index) => site({ id: type, type: type as WorldSite['type'], coordinates: { x: 46 + (index % 9), y: 50 } }))} />)

    expect(draw().named('restore')).toHaveLength(types.length)
  })
})

describe('sightings layer', () => {
  const owner = { player_id: 'p2', name: 'Autre', faction_code: FactionCode.THE_SYMBIOSIS, alliance_tag: null }

  it('draws foreign stacks as pennants, rings an ambush and skips stacks out of view', () => {
    render(<SightingsLayer view={VIEW} ownColor="#5dade2" posts={[]} stacks={[
      { coordinates: { x: 50, y: 50 }, owner, relation: 'enemy', stance: 'hold' },
      { coordinates: { x: 51, y: 50 }, owner, relation: 'ally', stance: 'ambush' },
      { coordinates: { x: 5, y: 5 }, owner, relation: 'enemy', stance: 'hold' },
    ] as never} />)

    const recorded = draw()
    expect(recorded.named('closePath')).toHaveLength(2)
    expect(recorded.named('stroke').filter(call => (call.dash as number[]).length > 0)).toHaveLength(1)
  })

  it('draws own posts by stance with their stack size', () => {
    render(<SightingsLayer view={VIEW} ownColor="#5dade2" stacks={[]} posts={[
      { id: 'p1', coordinates: { x: 50, y: 50 }, count: 12, kind: 'reconnaissance', stance: 'hold' },
      { id: 'p2', coordinates: { x: 51, y: 50 }, count: 5, kind: 'halt', stance: 'ambush' },
      { id: 'p3', coordinates: { x: 52, y: 50 }, count: 8, kind: 'halt', stance: 'intercept' },
      { id: 'p4', coordinates: { x: 5, y: 5 }, count: 1, kind: 'halt', stance: 'hold' },
    ] as never} />)

    const recorded = draw()
    expect(recorded.texts()).toEqual([ '12', '5', '8' ])
    // The scout's eye of the reconnaissance, the flag rectangles of the two halts.
    expect(recorded.named('quadraticCurveTo')).toHaveLength(2)
    expect(recorded.named('rect')).toHaveLength(2)
  })

  it('hides the stack sizes when zoomed out', () => {
    const far = mapWindow({ center: { x: 50, y: 50 }, zoom: 6, stage: STAGE })
    render(<SightingsLayer view={far} ownColor="#5dade2" stacks={[]} posts={[ { id: 'p1', coordinates: { x: 50, y: 50 }, count: 12, kind: 'halt', stance: 'hold' } ] as never} />)

    expect(draw().texts()).toEqual([])
  })
})

describe('markers layer', () => {
  const city: WorldMarkerCity = {
    id: 'c1',
    name: 'Aube',
    player_id: 'p',
    owner_name: 'Propriétaire',
    faction_code: FactionCode.THE_CONFEDERATION,
    alliance_tag: 'RUST',
    relation: 'mine',
    size: 1,
    coordinates: { x: 50, y: 50 },
    seen_at: null,
    stale: false,
  } as WorldMarkerCity
  const outpost: WorldMarkerOutpost = {
    id: 'o1',
    player_id: 'p',
    owner_name: 'Propriétaire',
    faction_code: FactionCode.THE_CONFEDERATION,
    alliance_tag: null,
    relation: 'enemy',
    seen_at: null,
    stale: false,
    type: OutpostType.TEMPORARY,
    coordinates: { x: 51, y: 50 },
  } as WorldMarkerOutpost
  const screenCity = (overrides: Partial<Extract<ScreenMarker, { kind: 'city' }>> = {}): ScreenMarker => ({
    kind: 'city', key: 'c1', marker: city, relation: 'mine', coordinates: city.coordinates, center: { x: 100, y: 100 }, radius: 10, current: false, stale: false, ...overrides,
  })
  const screenOutpost = (overrides: Partial<Extract<ScreenMarker, { kind: 'outpost' }>> = {}): ScreenMarker => ({
    kind: 'outpost', key: 'o1', marker: outpost, relation: 'enemy', coordinates: outpost.coordinates, center: { x: 200, y: 100 }, radius: 10, hollow: true, current: false, stale: false, ...overrides,
  })

  it('labels cities with their alliance tag when labels are on, never outposts', () => {
    render(<MarkersLayer showLabels markers={[ screenCity(), screenOutpost() ]} />)

    expect(draw().texts()).toEqual([ '[RUST] Aube' ])
  })

  it('draws no label when labels are off', () => {
    render(<MarkersLayer showLabels={false} markers={[ screenCity() ]} />)

    expect(draw().texts()).toEqual([])
  })

  it('fades a remembered settlement with a dashed outline', () => {
    render(<MarkersLayer showLabels={false} markers={[ screenCity({ stale: true }), screenOutpost({ hollow: false }) ]} />)

    const fills = draw().named('fill')
    expect(fills[0]).toMatchObject({ alpha: 0.5, dash: [ 3, 3 ] })
    expect(fills[1]).toMatchObject({ alpha: 1, dash: [] })
  })

  it('rings the current location, flags an occupied place and shields one in its répit', () => {
    render(<MarkersLayer showLabels={false} markers={[
      screenCity({ current: true, marker: { ...city, occupation: { relation: 'enemy' } } as WorldMarkerCity }),
      screenOutpost({ marker: { ...outpost, occupation_immune_until: Date.now() + 1000 } }),
    ]} />)

    const recorded = draw()
    // City disc, current ring, occupation ring; the glyph dot of « mine ».
    expect(recorded.named('arc').length).toBeGreaterThanOrEqual(3)
    // The occupation pennant and the répit shield are closed paths besides the outpost diamond.
    expect(recorded.named('closePath')).toHaveLength(3)
  })
})

describe('selection layer', () => {
  it('outlines the hovered and the selected cells', () => {
    render(<SelectionLayer view={VIEW} hovered={{ x: 49, y: 50 }} selected={{ x: 50, y: 50 }} pulseToken={0} />)

    expect(draw().named('strokeRect')).toHaveLength(2)
  })

  it('outlines a cell once when it is both hovered and selected', () => {
    render(<SelectionLayer view={VIEW} hovered={{ x: 50, y: 50 }} selected={{ x: 50, y: 50 }} pulseToken={0} />)

    expect(draw().named('strokeRect')).toHaveLength(1)
  })

  it('draws nothing without hover or selection', () => {
    render(<SelectionLayer view={VIEW} hovered={null} selected={null} pulseToken={0} />)

    expect(draw().calls).toHaveLength(0)
  })

  it('pulses the selection after a jump, growing the outline then settling', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    let clock = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
    render(<SelectionLayer view={VIEW} hovered={null} selected={{ x: 50, y: 50 }} pulseToken={1} />)

    clock = 1350
    const growing = draw().named('strokeRect')[0].args[2] as number
    act(() => frames.shift()?.(clock))
    expect(frames).toHaveLength(1)

    clock = 2000
    act(() => frames.shift()?.(clock))
    expect(frames).toHaveLength(0)
    const settled = draw().named('strokeRect')[0].args[2] as number
    expect(growing).toBeGreaterThan(settled)
  })
})

describe('terraform layer', () => {
  it('marks each terraformed cell in view', () => {
    render(<TerraformLayer view={VIEW} cells={[ { x: 50, y: 50 }, { x: 51, y: 51 }, { x: 5, y: 5 } ]} />)

    expect(draw().named('fill').filter(call => call.args[0] === 'evenodd')).toHaveLength(2)
  })
})
