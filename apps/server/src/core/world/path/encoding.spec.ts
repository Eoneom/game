import {
  decodePath,
  encodePath,
  movementPolyline,
  pathWaypoints,
} from '#core/world/path/encoding'

const cells = [
  {
    x: 3,
    y: 3,
  },
  {
    x: 4,
    y: 3,
  },
  {
    x: 5,
    y: 3,
  },
  {
    x: 6,
    y: 4,
  },
  {
    x: 6,
    y: 3,
  },
]

describe('path encoding (slice 055 §10)', () => {
  it('compresses runs of the same direction and decodes back', () => {
    const encoded = encodePath(cells)
    expect(encoded).toBe('3,3:a2bg')
    expect(decodePath(encoded)).toEqual(cells)
    expect(decodePath(encodePath([ cells[0] ]))).toEqual([ cells[0] ])
  })

  it('decodes nothing from an empty or malformed value', () => {
    expect(decodePath(null)).toEqual([])
    expect(decodePath('nope')).toEqual([])
  })

  it('keeps the turn points as the drawn polyline', () => {
    expect(pathWaypoints(cells)).toEqual([
      cells[0],
      cells[2],
      cells[3],
      cells[4],
    ])
    expect(movementPolyline({
      path: null,
      origin: cells[0],
      destination: cells[4],
    })).toEqual([
      [
        3,
        3,
      ],
      [
        6,
        3,
      ],
    ])
    expect(movementPolyline({
      path: encodePath(cells),
      origin: cells[0],
      destination: cells[4],
    })).toHaveLength(4)
  })
})
