import {
  components,
  neighbourIndex,
} from '#core/world/generation/grid'
import { CellHeap } from '#core/world/path/heap'
import { isPassableTerrain } from '#core/world/constant/terrain'
import {
  TERRAIN_GROUP,
  TERRAIN_IDS,
  Terrain,
  terrainIndex,
} from '#core/world/value/terrain'

/** Islands smaller than this are never bridged over water: they sink (sea, or drowned city when built on). Drowned cities
 * cut off by up to 3 sea cells get flooded streets to the shore instead. */
const SMALL_ISLAND = 400
/** Longest carved link (cost units: 1 per lowered peak, 3 per forded water cell). */
const MAX_LINK_COST = 40

const PASSABLE = TERRAIN_IDS.map(isPassableTerrain)
const PEAK = terrainIndex(Terrain.PEAK)
const MOUNTAIN = terrainIndex(Terrain.MOUNTAIN)
const MARSH = terrainIndex(Terrain.MARSH)
const SEA = terrainIndex(Terrain.SEA)
const DROWNED = terrainIndex(Terrain.DROWNED_CITY)

/**
 * Step 11 (slice 055 §3): every passable land cell must reach every other. Pockets cut off by peaks get a pass
 * (peaks lowered to mountain); large islands get a ford of marsh over the narrowest water; small islands sink.
 * Works in place; returns the number of cells changed.
 */
export const connectLand = ({
  size,
  terrain,
  features,
}: {
  size: number
  terrain: Uint8Array
  features: Uint8Array
}): number => {
  const total = size * size
  const passable = (index: number) => PASSABLE[terrain[index]]
  const {
    labels, sizes 
  } = components(size, passable, true)
  if (sizes.length <= 1) {
    return 0
  }
  let main = 0
  sizes.forEach((count, label) => {
    if (count > sizes[main]) {
      main = label
    }
  })
  const in_main = new Uint8Array(total)
  for (let index = 0; index < total; index += 1) {
    if (labels[index] === main) {
      in_main[index] = 1
    }
  }
  const order = sizes.map((count, label) => label).filter(label => label !== main).sort((a, b) => sizes[b] - sizes[a])
  const members = new Map<number, number[]>()
  for (let index = 0; index < total; index += 1) {
    const label = labels[index]
    if (label >= 0 && label !== main) {
      const list = members.get(label) ?? []
      list.push(index)
      members.set(label, list)
    }
  }

  const cost = new Float64Array(total)
  const came_from = new Int32Array(total)
  const stamp = new Int32Array(total)
  const heap = new CellHeap(1024)
  let changed = 0
  order.forEach((label, generation) => {
    const cells = members.get(label) ?? []
    if (cells.length === 0 || in_main[cells[0]]) {
      return
    }
    const drowned = cells.every(cell => terrain[cell] === DROWNED)
    const ford = drowned || sizes[label] >= SMALL_ISLAND
    heap.clear()
    for (const cell of cells) {
      stamp[cell] = generation + 1
      cost[cell] = 0
      came_from[cell] = -1
      heap.push(cell, 0)
    }
    let reached = -1
    while (heap.size > 0) {
      const index = heap.pop()
      if (in_main[index]) {
        reached = index
        break
      }
      if (cost[index] > MAX_LINK_COST) {
        break
      }
      for (let direction = 0; direction < 8; direction += 2) {
        const neighbour = neighbourIndex(size, index, direction)
        if (neighbour < 0) {
          continue
        }
        let step: number
        if (in_main[neighbour] || (passable(neighbour) && labels[neighbour] === label)) {
          step = 0
        } else if (terrain[neighbour] === PEAK) {
          step = 1
        } else if (ford && !passable(neighbour)) {
          step = drowned ? 30 : 3
        } else if (passable(neighbour)) {
          step = 0.5
        } else {
          continue
        }
        const next = cost[index] + step
        if (stamp[neighbour] !== generation + 1 || next < cost[neighbour]) {
          stamp[neighbour] = generation + 1
          cost[neighbour] = next
          came_from[neighbour] = index
          heap.push(neighbour, next)
        }
      }
    }
    if (reached >= 0) {
      for (let index = reached; index >= 0; index = came_from[index]) {
        if (terrain[index] === PEAK) {
          terrain[index] = MOUNTAIN
          changed += 1
        } else if (!passable(index)) {
          terrain[index] = drowned ? DROWNED : MARSH
          features[index] = 0
          changed += 1
        }
        in_main[index] = 1
      }
      for (const cell of cells) {
        in_main[cell] = 1
      }
      return
    }
    for (const cell of cells) {
      terrain[cell] = TERRAIN_GROUP[TERRAIN_IDS[terrain[cell]]] === 'human' ? DROWNED : SEA
      features[cell] = 0
      changed += 1
    }
  })
  return changed
}
