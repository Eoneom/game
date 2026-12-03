import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { FEATURE_BITS, FactionCode, Feature, OutpostType, TERRAIN_IDS, UNKNOWN_TERRAIN_INDEX, Terrain, WORLD_SIZE, WorldMarkerCity, WorldTarget } from '@eoneom/api-client'

import { MarkersLayer } from '#map/layers/markers'
import { MovementsLayer } from '#map/layers/movements'
import { OverlayLayer } from '#map/layers/overlay'
import { SelectionLayer } from '#map/layers/selection'
import { TERRITORY_BORDERS_ONLY_ZOOM, TerritoryLayer } from '#map/layers/territory'
import { TerrainLayer } from '#map/layers/terrain'
import { screenMarkers } from '#map/markers'
import { LABEL_MIN_CELL_PX, mapWindow } from '#map/viewport'
import { WorldTerrainGrid } from '#map/relief'

const konva = vi.hoisted(() => ({ shapes: [] as { sceneFunc: (context: unknown) => void }[] }))

vi.mock('react-konva', () => ({
  Layer: ({ children }: { children: React.ReactNode }) => <div data-testid="layer">{children}</div>,
  Group: ({ children }: { children: React.ReactNode }) => <div data-testid="group">{children}</div>,
  Shape: (props: { sceneFunc: (context: unknown) => void }) => {
    konva.shapes.push(props)
    return <div data-testid="shape" />
  },
}))

/** Canvas 2D stand-in that counts every method call. */
const recordingContext = () => {
  const calls: Record<string, number> = {}
  const state: Record<string | symbol, unknown> = {}
  const raw = new Proxy(state, {
    get: (target, property) => {
      if (property === 'measureText') return () => ({ width: 24 })
      if (property in target) return target[property]
      return () => {
        calls[String(property)] = (calls[String(property)] ?? 0) + 1
      }
    },
    set: (target, property, value) => {
      target[property] = value
      return true
    },
  })
  const draws = (names: string[]) => names.reduce((sum, name) => sum + (calls[name] ?? 0), 0)
  return { context: { _context: raw }, calls, draws }
}

const DRAW_CALLS = [ 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText' ]
const STAGE = { width: 1480, height: 860 }
/** Plain everywhere, a river along row 50, a road along column 50 and a bridge where they cross (slice 055). */
const GRID: WorldTerrainGrid = (() => {
  const total = WORLD_SIZE * WORLD_SIZE
  const features = new Uint8Array(total)
  for (let x = 1; x <= WORLD_SIZE; x++) features[(50 - 1) * WORLD_SIZE + x - 1] |= FEATURE_BITS[Feature.RIVER]
  for (let y = 1; y <= WORLD_SIZE; y++) features[(y - 1) * WORLD_SIZE + 50 - 1] |= FEATURE_BITS[Feature.ROAD]
  features[(50 - 1) * WORLD_SIZE + 50 - 1] |= FEATURE_BITS[Feature.BRIDGE]
  return {
    size: WORLD_SIZE,
    seed: 1,
    generator_version: 1,
    terrain: new Uint8Array(total).fill(TERRAIN_IDS.indexOf(Terrain.PLAIN)),
    ids: [ ...TERRAIN_IDS ],
    altitude: new Uint8Array(total).fill(100),
    features,
    unknown_index: UNKNOWN_TERRAIN_INDEX,
  }
})()

const city = (index: number): WorldMarkerCity => ({
  id: `c${index}`,
  name: `Ville ${index}`,
  player_id: 'p',
  owner_name: 'Owner',
  faction_code: FactionCode.THE_ASH_LITURGY,
  alliance_tag: null,
  relation: index % 2 ? 'enemy' : 'system',
  size: 1,
  coordinates: { x: 15 + (index % 70), y: 30 + Math.floor(index / 70) },
  seen_at: null,
  stale: false,
})

afterEach(() => {
  cleanup()
  konva.shapes.length = 0
})

describe('map layers (slice 044)', () => {
  it('draws markers as small dots without labels at the two farther zoom levels (slice 055)', () => {
    const near = mapWindow({ center: { x: 50, y: 50 }, zoom: 6, stage: STAGE })
    const far = mapWindow({ center: { x: 50, y: 50 }, zoom: 8, stage: STAGE })
    const cities = Array.from({ length: 4 }, (_, index) => city(index))
    expect(screenMarkers({ cities, outposts: [], view: far, current: null }).every(marker => marker.radius <= 4)).toBe(true)
    expect(screenMarkers({ cities, outposts: [], view: near, current: null }).every(marker => marker.radius >= 5)).toBe(true)
    expect(far.cellSize).toBeLessThan(LABEL_MIN_CELL_PX)
  })


  it('draws level 6 with 300 markers in five shapes and a bounded number of draw calls', () => {
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 6, stage: STAGE })
    const markers = screenMarkers({ cities: Array.from({ length: 300 }, (_, index) => city(index)), outposts: [], view, current: null })
    expect(markers).toHaveLength(300)

    const { getAllByTestId } = render(
      <>
        <TerrainLayer view={view} grid={GRID} />
        <OverlayLayer view={view} metric={null} exploration={undefined} occupied={[]} showValues={false} targets={null} wreckage={null} now={0} />
        <MarkersLayer markers={markers} showLabels={false} />
        <MovementsLayer view={view} stage={STAGE} arrows={[]} rings={[]} showAllEta={false} hoveredId={null} selectedId={null} ownColor="#5dade2" />
        <SelectionLayer view={view} hovered={null} selected={null} pulseToken={0} />
      </>
    )
    // Terrain, overlay and markers are groups the page puts in shared layers; movements and selection keep their own.
    expect(getAllByTestId('group')).toHaveLength(3)
    expect(getAllByTestId('layer')).toHaveLength(2)
    expect(getAllByTestId('shape')).toHaveLength(5)

    const terrain = recordingContext()
    konva.shapes[0].sceneFunc(terrain.context)
    // Background, one stroke per line kind (dry riverbeds, rivers, roads), the bridge mark and one grid stroke; the
    // relief itself is one drawImage of the pre-rendered world (no canvas in jsdom).
    expect(terrain.draws(DRAW_CALLS)).toBe(6)
    expect(terrain.calls.lineTo).toBeLessThanOrEqual(2 * (view.range.max_x - view.range.min_x + 3) + 2 * (view.range.max_y - view.range.min_y + 3) + 200)

    const markerContext = recordingContext()
    konva.shapes[2].sceneFunc(markerContext.context)
    expect(markerContext.draws(DRAW_CALLS)).toBeLessThanOrEqual(600)
  })

  it('colours explored cells only and hatches the others', () => {
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 1, stage: { width: 700, height: 700 } })
    const exploration = new Map([ [ '50:50', { plastic: 1.8, mushroom: 1, solar: 1, water: 1 } ], [ '51:50', { plastic: 0.6, mushroom: 1, solar: 1, water: 1 } ] ])
    render(<OverlayLayer view={view} metric="plastic" exploration={exploration} occupied={[ { x: 50, y: 50 } ]} showValues targets={null} wreckage={null} now={0} />)

    const overlay = recordingContext()
    konva.shapes[0].sceneFunc(overlay.context)
    // Two explored cells → two coloured rects (+ one occupied outline), the other 79 of the 9 × 9 range are hatched.
    expect(overlay.calls.rect).toBe(3)
    expect(overlay.calls.fill).toBe(2)
    expect(overlay.calls.fillText).toBe(2)
    expect(overlay.calls.moveTo).toBe(79 * 3)
  })

  it('fogs targets without a spy report and badges the others with the report age', () => {
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 1, stage: { width: 700, height: 700 } })
    const target = (id: string, x: number, intel: WorldTarget['intel']): WorldTarget => ({
      kind: 'outpost',
      id,
      category: 'target',
      relation: 'system',
      name: null,
      outpost_type: OutpostType.PERMANENT,
      owner_player_id: 'sys',
      owner_name: 'Harrow',
      alliance_tag: 'SYS',
      faction_code: FactionCode.THE_ASH_LITURGY,
      size: null,
      coordinates: { x, y: 50 },
      nearest: { kind: 'city', id: 'home', coordinates: { x: 48, y: 50 }, distance: 2 },
      intel,
      seen_at: null,
    })
    render(
      <OverlayLayer
        view={view}
        metric={null}
        exploration={undefined}
        occupied={[]}
        showValues={false}
        targets={[
          target('fog', 50, null),
          target('known', 52, { report_id: 'r', recorded_at: 0, tier: 2, troop_count: 3, defenses_known: true, estimated: { attack: 10, life: 20 } }),
        ]}
        wreckage={null}
        now={2 * 3_600_000}
      />
    )
    const texts: string[] = []
    const overlay = recordingContext()
    ;(overlay.context._context as unknown as { fillText: (text: string) => void }).fillText = (text: string) => texts.push(text)
    konva.shapes[0].sceneFunc(overlay.context)
    expect(texts).toEqual([ '?', '2 h' ])
  })

  it('draws a wreckage marker for each known cell, faded when seen more than 24 h ago (slice 048)', () => {
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 1, stage: { width: 700, height: 700 } })
    render(
      <OverlayLayer
        view={view}
        metric={null}
        exploration={undefined}
        occupied={[]}
        showValues={false}
        targets={null}
        wreckage={[
          { coordinates: { x: 50, y: 50 }, fresh: true },
          { coordinates: { x: 51, y: 50 }, fresh: false },
          // Off screen: not drawn.
          { coordinates: { x: 5, y: 5 }, fresh: true },
        ]}
        now={0}
      />
    )
    const alphas: unknown[] = []
    const overlay = recordingContext()
    const raw = overlay.context._context as unknown as { fill: () => void; globalAlpha: unknown }
    raw.fill = () => alphas.push(raw.globalAlpha)
    konva.shapes[0].sceneFunc(overlay.context)
    expect(alphas).toEqual([ 1, 0.45 ])
  })

  it('draws no wreckage when the layer is off', () => {
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 1, stage: { width: 700, height: 700 } })
    render(<OverlayLayer view={view} metric={null} exploration={undefined} occupied={[]} showValues={false} targets={null} wreckage={null} now={0} />)
    const overlay = recordingContext()
    konva.shapes[0].sceneFunc(overlay.context)
    expect(overlay.draws(DRAW_CALLS)).toBe(0)
  })
})

describe('territory layer (slice 065)', () => {
  const territory = {
    owners: [
      { player_id: 'me', name: 'Moi', alliance_tag: null, faction_code: FactionCode.THE_CONFEDERATION, relation: 'mine' as const },
      { player_id: 'p2', name: 'Bob', alliance_tag: 'TAG', faction_code: FactionCode.THE_ASH_LITURGY, relation: 'enemy' as const },
    ],
    // A 3 × 3 block of mine at (49…51, 49…51) and a lone enemy cell east of it.
    rows: [ [ 49, 49, 51, 0 ], [ 50, 49, 51, 0 ], [ 50, 52, 52, 1 ], [ 51, 49, 51, 0 ] ] as [number, number, number, number][],
  }

  it('fills the claimed runs at 10 % and strokes each owner\'s border once, in one shape', () => {
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 3, stage: { width: 700, height: 700 } })
    const { getAllByTestId } = render(<TerritoryLayer view={view} territory={territory} zoom={3} />)
    expect(getAllByTestId('shape')).toHaveLength(1)
    const recorded = recordingContext()
    konva.shapes[0].sceneFunc(recorded.context)
    expect(recorded.calls.fillRect).toBe(4)
    // One path per owner: 12 outer edges of the block, the 4 sides of the lone cell.
    expect(recorded.calls.stroke).toBe(2)
    expect(recorded.calls.lineTo).toBe(16)
  })

  it('draws borders only from zoom level 5', () => {
    expect(TERRITORY_BORDERS_ONLY_ZOOM).toBe(5)
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 5, stage: { width: 700, height: 700 } })
    render(<TerritoryLayer view={view} territory={territory} zoom={5} />)
    const recorded = recordingContext()
    konva.shapes[0].sceneFunc(recorded.context)
    expect(recorded.calls.fillRect).toBeUndefined()
    expect(recorded.calls.stroke).toBe(2)
  })

  it('draws nothing without claimed cells', () => {
    const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 3, stage: { width: 700, height: 700 } })
    const { queryAllByTestId } = render(<TerritoryLayer view={view} territory={{ owners: [], rows: [] }} zoom={3} />)
    expect(queryAllByTestId('shape')).toHaveLength(0)
  })
})
