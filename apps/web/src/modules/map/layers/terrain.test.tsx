import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { FEATURE_BITS, Feature, TERRAIN_IDS, Terrain, UNKNOWN_TERRAIN_INDEX, type VisionSource } from '@eoneom/api-client'

import { TerrainLayer, reliefImage, visionWash } from '#map/layers/terrain'
import { mapWindow } from '#map/viewport'
import type { WorldTerrainGrid } from '#map/relief'
import { recordingContext } from '../../../test-utils/canvas'

const konva = vi.hoisted(() => ({ shapes: [] as { sceneFunc: (context: unknown) => void }[] }))

vi.mock('react-konva', () => ({
  Group: ({ children }: { children: React.ReactNode }) => <div data-testid="group">{children}</div>,
  Shape: (props: { sceneFunc: (context: unknown) => void }) => {
    konva.shapes.push(props)
    return <div data-testid="shape" />
  },
}))

/** What `putImageData` received, per canvas. */
const painted: { data: Uint8ClampedArray, width: number }[] = []

class FakeImageData {
  constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
}

const SIZE = 10
const at = (x: number, y: number) => (y - 1) * SIZE + (x - 1)

/** 10 × 10 plain, the west column unknown; a river along row 5 crossed by a road on column 5 (a bridge), a dam, a dry bed. */
const grid = (): WorldTerrainGrid => {
  const features = new Uint8Array(SIZE * SIZE)
  for (let x = 2; x <= SIZE; x++) features[at(x, 5)] |= FEATURE_BITS[Feature.RIVER]
  for (let y = 1; y <= SIZE; y++) features[at(5, y)] |= FEATURE_BITS[Feature.ROAD]
  features[at(5, 5)] |= FEATURE_BITS[Feature.BRIDGE]
  features[at(8, 5)] |= FEATURE_BITS[Feature.DAM]
  features[at(3, 8)] |= FEATURE_BITS[Feature.DRY_RIVERBED]
  features[at(4, 9)] |= FEATURE_BITS[Feature.DRY_RIVERBED]
  const terrain = new Uint8Array(SIZE * SIZE).fill(TERRAIN_IDS.indexOf(Terrain.PLAIN))
  for (let y = 1; y <= SIZE; y++) terrain[at(1, y)] = UNKNOWN_TERRAIN_INDEX
  return {
    size: SIZE,
    seed: 1,
    generator_version: 1,
    terrain,
    ids: [ ...TERRAIN_IDS ],
    altitude: new Uint8Array(SIZE * SIZE).fill(100),
    features,
    unknown_index: UNKNOWN_TERRAIN_INDEX,
  }
}

/** Alpha of the wash pixel of cell (x, y): north row first. */
const washAlpha = (data: Uint8ClampedArray, x: number, y: number) => data[((SIZE - y) * SIZE + (x - 1)) * 4 + 3]

const drawTerrain = (props: Partial<React.ComponentProps<typeof TerrainLayer>>, zoom: 1 | 8 = 1) => {
  const view = mapWindow({ center: { x: 5, y: 5 }, zoom, stage: { width: 700, height: 700 } })
  render(<TerrainLayer view={view} grid={undefined} {...props} />)
  const recorded = recordingContext()
  konva.shapes[konva.shapes.length - 1].sceneFunc(recorded.context)
  return recorded
}

describe('terrain layer with a 2D canvas (slices 055, 064)', () => {
  beforeEach(() => {
    vi.stubGlobal('ImageData', FakeImageData)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      putImageData: (image: FakeImageData) => painted.push({ data: image.data, width: image.width }),
    }) as never)
  })

  afterEach(() => {
    cleanup()
    konva.shapes.length = 0
    painted.length = 0
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('pre-renders the relief once per world and keeps the feature lines', () => {
    const world = grid()

    const image = reliefImage(world)

    expect(image.canvas).toBeInstanceOf(HTMLCanvasElement)
    expect(painted).toHaveLength(1)
    expect(Array.from(image.bridges)).toEqual([ 5, 5 ])
    expect(Array.from(image.dams)).toEqual([ 8, 5 ])
    // The dry bed joins two diagonal cells.
    expect(Array.from(image.dry_riverbeds)).toEqual([ 3, 8, 4, 9 ])
    expect(reliefImage(world)).toBe(image)
    expect(painted).toHaveLength(1)
  })

  it('darkens the mapped cells out of sight and leaves the unknown ones and the vision discs clear', () => {
    const world = grid()
    const sources: VisionSource[] = [ { x: 5, y: 5, radius: 2 } as VisionSource, { x: 10, y: 10, radius: 1 } as VisionSource ]

    const wash = visionWash(world, sources)

    expect(wash).toBeInstanceOf(HTMLCanvasElement)
    const [ { data } ] = painted
    // Unknown west column: transparent.
    expect(washAlpha(data, 1, 3)).toBe(0)
    // Inside the Manhattan disc of radius 2 around (5, 5).
    expect([ washAlpha(data, 5, 5), washAlpha(data, 7, 5), washAlpha(data, 6, 6), washAlpha(data, 5, 3) ]).toEqual([ 0, 0, 0, 0 ])
    // The corner source clipped to the world.
    expect([ washAlpha(data, 10, 10), washAlpha(data, 9, 10), washAlpha(data, 10, 9) ]).toEqual([ 0, 0, 0 ])
    // Mapped but out of sight: 35 % dark.
    expect(washAlpha(data, 7, 7)).toBe(89)
    expect(washAlpha(data, 8, 5)).toBe(89)

    // Same grid and sources: cached; new sources: rebuilt.
    expect(visionWash(world, sources)).toBe(wash)
    expect(painted).toHaveLength(1)
    visionWash(world, [ ...sources ])
    expect(painted).toHaveLength(2)
  })

  it('draws the relief, the lines, the bridge and dam marks, the wash and the grid at a near zoom', () => {
    const recorded = drawTerrain({ grid: grid(), vision: [ { x: 5, y: 5, radius: 1 } as VisionSource ] })

    // The relief, then the wash over it.
    expect(recorded.named('drawImage')).toHaveLength(2)
    // Dry beds (dashed), rivers, roads, then the grid.
    expect(recorded.named('stroke')).toHaveLength(4)
    expect(recorded.named('stroke')[0].dash).not.toEqual([])
    // Background, the bridge and the dam.
    expect(recorded.named('fillRect')).toHaveLength(3)
    expect(recorded.state.imageSmoothingEnabled).toBe(false)
  })

  it('leaves out the marks and the grid when cells are small, and the wash without vision sources', () => {
    const recorded = drawTerrain({ grid: grid() }, 8)

    expect(recorded.named('drawImage')).toHaveLength(1)
    expect(recorded.named('stroke')).toHaveLength(3)
    expect(recorded.named('fillRect')).toHaveLength(1)
  })

  it('only paints the background before the world is downloaded', () => {
    const recorded = drawTerrain({ grid: undefined })

    expect(recorded.calls.map(call => call.name)).toEqual([ 'fillRect' ])
  })
})
