import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'

import { PathLayer, pathPolyline } from '#map/layers/path'
import { mapWindow, worldToStage } from '#map/viewport'
import { formatRoute, pathSteps } from '#movement/format'

const konva = vi.hoisted(() => ({ shapes: [] as { sceneFunc: (context: unknown) => void }[] }))

vi.mock('react-konva', () => ({
  Layer: ({ children }: { children: React.ReactNode }) => <div data-testid="layer">{children}</div>,
  Group: ({ children }: { children: React.ReactNode }) => <div data-testid="group">{children}</div>,
  Shape: (props: { sceneFunc: (context: unknown) => void }) => {
    konva.shapes.push(props)
    return <div data-testid="shape" />
  },
}))

afterEach(() => {
  cleanup()
  konva.shapes.length = 0
})

const view = mapWindow({ center: { x: 50, y: 50 }, zoom: 3, stage: { width: 900, height: 600 } })
const PATH: [number, number][] = [ [ 45, 48 ], [ 48, 51 ], [ 48, 55 ] ]

describe('route drawing (slice 055 §8)', () => {
  it('maps the turn points to cell centres on the stage', () => {
    const line = pathPolyline(PATH, view)
    const end = worldToStage({ x: 48, y: 55 }, view)
    expect(line).toHaveLength(3)
    expect(line[2]).toEqual({ x: end.px, y: end.py })
  })

  it('draws each route as a casing and a coloured line ending in a dot', () => {
    render(<PathLayer view={view} paths={[ { key: 'planned', points: PATH, color: '#ffe27a', dashed: true }, { key: 'one', points: [ [ 1, 1 ] ], color: '#fff' } ]} />)
    const calls: Record<string, number> = {}
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (target, property) => property in target ? target[property] : () => {
        calls[String(property)] = (calls[String(property)] ?? 0) + 1
      },
      set: (target, property, value) => {
        target[property] = value
        return true
      },
    })
    konva.shapes[0].sceneFunc({ _context: ctx })
    // One path of 3 points (a single point is skipped): casing + line, two lineTo each, and the end dot.
    expect(calls.stroke).toBe(2)
    expect(calls.lineTo).toBe(4)
    expect(calls.fill).toBe(1)
  })

  it('counts the cells of a route and words the summary', () => {
    expect(pathSteps(PATH)).toBe(7)
    expect(pathSteps(undefined)).toBe(0)
    expect(formatRoute({ steps: 34, road_steps: 12 })).toBe('34 cases, dont 12 de route')
    expect(formatRoute({ steps: 1, road_steps: 0 })).toBe('1 case')
  })
})
