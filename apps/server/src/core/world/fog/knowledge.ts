import { WORLD_SIZE } from '../constant/size'
import type { Coordinates } from '../value/coordinates'

/** One bit per cell of the 400 × 400 world: 20 000 bytes (`player_map.mapped`, slice 064 §3). */
export const MAP_CELL_COUNT = WORLD_SIZE * WORLD_SIZE
export const MAP_BITMAP_BYTES = MAP_CELL_COUNT / 8

/** Index of a cell, the `WorldCellCache` order: `(y − 1) × 400 + (x − 1)`. */
export const cellIndexOf = ({
  x, y
}: Coordinates): number => (y - 1) * WORLD_SIZE + (x - 1)

export const coordinatesOfIndex = (index: number): Coordinates => ({
  x: (index % WORLD_SIZE) + 1,
  y: Math.floor(index / WORLD_SIZE) + 1,
})

export const isInWorld = ({
  x, y
}: Coordinates): boolean => x >= 1 && x <= WORLD_SIZE && y >= 1 && y <= WORLD_SIZE

const POPCOUNT = new Uint8Array(256).map((_, value) => {
  let count = 0
  for (let bits = value; bits > 0; bits >>= 1) {
    count += bits & 1
  }
  return count
})

/**
 * What a player knows of the map (slice 064 §3): bit `i` (byte `i >> 3`, bit `i & 7`, least significant first) is set
 * when the cell of index `i` is Cartographié. Immutable: `reveal` and `union` return a new value.
 */
export class MapKnowledge {
  private constructor(private readonly bits: Uint8Array) {}

  static empty(): MapKnowledge {
    return new MapKnowledge(new Uint8Array(MAP_BITMAP_BYTES))
  }

  /** From a stored bitmap; a shorter one (older world) is padded with unknown cells. */
  static fromBytes(bytes: Uint8Array): MapKnowledge {
    const bits = new Uint8Array(MAP_BITMAP_BYTES)
    bits.set(bytes.subarray(0, MAP_BITMAP_BYTES))
    return new MapKnowledge(bits)
  }

  static fromIndices(indices: Iterable<number>): MapKnowledge {
    return MapKnowledge.empty().reveal(indices).knowledge
  }

  has(coordinates: Coordinates): boolean {
    return isInWorld(coordinates) && this.hasIndex(cellIndexOf(coordinates))
  }

  hasIndex(index: number): boolean {
    return index >= 0 && index < MAP_CELL_COUNT && (this.bits[index >> 3] & (1 << (index & 7))) !== 0
  }

  /** Sets the bits; `newly` lists the indices that were unknown, each once, in the given order. */
  reveal(indices: Iterable<number>): { knowledge: MapKnowledge, newly: number[] } {
    const bits = new Uint8Array(this.bits)
    const newly: number[] = []
    for (const index of indices) {
      if (index < 0 || index >= MAP_CELL_COUNT) {
        continue
      }
      const byte = index >> 3
      const mask = 1 << (index & 7)
      if ((bits[byte] & mask) === 0) {
        bits[byte] |= mask
        newly.push(index)
      }
    }
    return {
      knowledge: newly.length > 0 ? new MapKnowledge(bits) : this,
      newly,
    }
  }

  union(other: MapKnowledge): MapKnowledge {
    const bits = new Uint8Array(this.bits)
    for (let index = 0; index < MAP_BITMAP_BYTES; index++) {
      bits[index] |= other.bits[index]
    }
    return new MapKnowledge(bits)
  }

  count(): number {
    let total = 0
    for (let index = 0; index < MAP_BITMAP_BYTES; index++) {
      total += POPCOUNT[this.bits[index]]
    }
    return total
  }

  /** Every known index, ascending. */
  *indices(): Generator<number> {
    for (let byte = 0; byte < MAP_BITMAP_BYTES; byte++) {
      const value = this.bits[byte]
      if (value === 0) {
        continue
      }
      for (let bit = 0; bit < 8; bit++) {
        if ((value & (1 << bit)) !== 0) {
          yield (byte << 3) | bit
        }
      }
    }
  }

  /** A copy of the bitmap, to store. */
  toBytes(): Uint8Array {
    return new Uint8Array(this.bits)
  }
}
