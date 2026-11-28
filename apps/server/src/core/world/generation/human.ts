import {
  components,
  distanceFrom,
  neighbourIndex,
} from '#core/world/generation/grid'
import type { Hydrology } from '#core/world/generation/hydrology'
import { GradientNoise } from '#core/world/generation/noise'
import {
  hashSeed,
  seededStream,
} from '#core/world/generation/random'
import { CellHeap } from '#core/world/path/heap'
import { SEA_LEVEL } from '#core/world/constant/terrain'
import { FEATURE_BITS } from '#core/world/value/feature'
import {
  TERRAIN_GROUP,
  TERRAIN_IDS,
  Terrain,
  terrainIndex,
} from '#core/world/value/terrain'

/** Human group (ruins, megacities, data centres) share of the land (slice 055 §3). */
const HUMAN_SHARE = 0.08
const DATACENTER_SHARE = 0.011
const LAND_PER_MEGACITY = 21000
const LAND_PER_DROWNED_TOWN = 26000

const T = {
  sea: terrainIndex(Terrain.SEA),
  lake: terrainIndex(Terrain.LAKE),
  drowned: terrainIndex(Terrain.DROWNED_CITY),
  marsh: terrainIndex(Terrain.MARSH),
  salt: terrainIndex(Terrain.SALT_FLAT),
  ruins: terrainIndex(Terrain.RUINS),
  megacity: terrainIndex(Terrain.MEGACITY),
  datacenter: terrainIndex(Terrain.DATACENTER),
}

/** Road building cost of a terrain index; `Infinity` for water and peaks. */
const ROAD_COST: Record<Terrain, number> = {
  [Terrain.SEA]: Infinity,
  [Terrain.LAKE]: Infinity,
  [Terrain.PEAK]: Infinity,
  [Terrain.DROWNED_CITY]: 9,
  [Terrain.MARSH]: 4,
  [Terrain.PLAIN]: 1,
  [Terrain.SCRUB]: 1.1,
  [Terrain.SCORCHED_PLAIN]: 1.1,
  [Terrain.DESERT]: 1.4,
  [Terrain.DUNES]: 3,
  [Terrain.SALT_FLAT]: 1.2,
  [Terrain.FOREST]: 2.5,
  [Terrain.DEAD_FOREST]: 1.6,
  [Terrain.HILLS]: 2.2,
  [Terrain.MOUNTAIN]: 6,
  [Terrain.RUINS]: 1,
  [Terrain.MEGACITY]: 1,
  [Terrain.DATACENTER]: 2,
}
const ROAD_COST_BY_INDEX = TERRAIN_IDS.map(terrain => ROAD_COST[terrain])
const RIVER_ROAD_COST = 6
const EXISTING_ROAD_FACTOR = 0.35

const OPEN_TERRAINS = new Set([
  Terrain.PLAIN,
  Terrain.SCRUB,
  Terrain.SCORCHED_PLAIN,
  Terrain.DESERT,
].map(terrainIndex))

/**
 * Step 10 (slice 055 §3), the ruins of our era: cells are scored for « where a city would have been » (river mouths,
 * confluences, coasts, flat fertile land near water). A few megacities (on or next to water) get a ring of ruined
 * suburbs and underground; the old coast under the risen sea near them becomes drowned city; towns fill the best
 * remaining spots; roads link them along the cheapest terrain (bridges over rivers); dams stand below the largest
 * reservoirs; data-centre fields sit on flat land near rivers and roads. Works in place.
 */
export const placeHumanLayer = ({
  seed,
  size,
  terrain,
  features,
  altitude,
  slope,
  hydrology,
}: {
  seed: number
  size: number
  terrain: Uint8Array
  features: Uint8Array
  altitude: Float32Array
  slope: Float32Array
  hydrology: Hydrology
}): void => {
  const total = size * size
  const random = seededStream(hashSeed(seed, 'human'))
  const noise = new GradientNoise(hashSeed(seed, 'sprawl'))
  const isRiver = (index: number) => (features[index] & (FEATURE_BITS.river | FEATURE_BITS.dry_riverbed)) !== 0
  const isWater = (index: number) => terrain[index] === T.sea || terrain[index] === T.lake || terrain[index] === T.drowned
  const group = (index: number) => TERRAIN_GROUP[TERRAIN_IDS[terrain[index]]]
  // Salt flats are dried lakes: rivers still end there, so nothing is built on them.
  const buildable = (index: number) => !isWater(index) && group(index) !== 'relief' && group(index) !== 'human'
    && terrain[index] !== T.marsh && terrain[index] !== T.salt

  let land = 0
  for (let index = 0; index < total; index += 1) {
    if (!isWater(index)) {
      land += 1
    }
  }

  const river_distance = distanceFrom(size, isRiver, 8)
  const coast_distance = distanceFrom(size, index => terrain[index] === T.sea || hydrology.flooded[index] === 1, 8)
  const score = new Float64Array(total).fill(-Infinity)
  for (let index = 0; index < total; index += 1) {
    if (!buildable(index)) {
      continue
    }
    const x = (index % size) / size
    const y = Math.floor(index / size) / size
    const confluence = isRiver(index) ? Math.log10(Math.max(1, hydrology.accumulation[index])) / 3 : 0
    score[index] = 2 * Math.max(0, 1 - river_distance[index] / 4)
      + 1.5 * Math.max(0, 1 - coast_distance[index] / 5)
      + confluence
      - slope[index] / 8
      - Math.max(0, altitude[index] - SEA_LEVEL) / 110
      + 0.35 * noise.fbm(x * 12, y * 12, 2)
  }
  const nextToWater = (index: number) => {
    if (isRiver(index)) {
      return true
    }
    for (let direction = 0; direction < 8; direction += 1) {
      const neighbour = neighbourIndex(size, index, direction)
      if (neighbour >= 0 && (terrain[neighbour] === T.sea || terrain[neighbour] === T.lake)) {
        return true
      }
    }
    return false
  }
  const ranked = Array.from({ length: total }, (_, index) => index)
    .filter(index => score[index] > -Infinity)
    .sort((a, b) => score[b] - score[a])

  const centres: number[] = []
  const chebyshev = (a: number, b: number) => Math.max(Math.abs((a % size) - (b % size)), Math.abs(Math.floor(a / size) - Math.floor(b / size)))
  const disk = (centre: number, radius: number, visit: (index: number, distance: number) => void) => {
    const cx = centre % size
    const cy = Math.floor(centre / size)
    const reach = Math.ceil(radius)
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const x = cx + dx
        const y = cy + dy
        if (x < 0 || y < 0 || x >= size || y >= size) {
          continue
        }
        const index = y * size + x
        const wobble = noise.get(x / 3.1, y / 3.1) * radius * 0.25
        const distance = Math.sqrt(dx * dx + dy * dy)
        if (distance <= radius + wobble) {
          visit(index, distance)
        }
      }
    }
  }
  let human = 0
  const make = (index: number, value: number) => {
    if (group(index) !== 'human') {
      human += 1
    }
    terrain[index] = value
  }

  // Megacities, on or next to water.
  const megacity_count = Math.max(2, Math.round(land / LAND_PER_MEGACITY))
  const megacity_spacing = Math.round(size * 0.17)
  for (const index of ranked) {
    if (centres.length >= megacity_count) {
      break
    }
    if (!nextToWater(index) || centres.some(centre => chebyshev(centre, index) < megacity_spacing)) {
      continue
    }
    centres.push(index)
    const core = 3.6 + random() * 1.6
    const suburbs = 7.5 + random() * 2.5
    disk(index, suburbs, (cell, distance) => {
      if (distance <= core && (buildable(cell) || cell === index)) {
        make(cell, T.megacity)
        features[cell] |= FEATURE_BITS.underground
      } else if (buildable(cell)) {
        make(cell, T.ruins)
        if (distance <= suburbs * 0.7 && random() < 0.7) {
          features[cell] |= FEATURE_BITS.underground
        }
      }
    })
    disk(index, 12, cell => {
      if (hydrology.flooded[cell] && terrain[cell] !== T.megacity) {
        terrain[cell] = T.drowned
        features[cell] = 0
      }
    })
  }
  const megacities = centres.length

  // Old coastal towns now under the risen sea.
  const drowned_count = Math.max(2, Math.round(land / LAND_PER_DROWNED_TOWN))
  const drowned_centres: number[] = []
  const coastal = Array.from({ length: total }, (_, index) => index)
    .filter(index => hydrology.flooded[index] === 1 && terrain[index] !== T.drowned && river_distance[index] <= 3)
  for (let index = coastal.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const kept = coastal[index]
    coastal[index] = coastal[swap]
    coastal[swap] = kept
  }
  for (const index of coastal) {
    if (drowned_centres.length >= drowned_count) {
      break
    }
    if (drowned_centres.some(centre => chebyshev(centre, index) < size * 0.08)) {
      continue
    }
    drowned_centres.push(index)
    disk(index, 3.5, cell => {
      if (hydrology.flooded[cell]) {
        terrain[cell] = T.drowned
        features[cell] = 0
      }
    })
  }

  // Towns until the human share (less the data centres) is reached.
  const towns_target = land * (HUMAN_SHARE - DATACENTER_SHARE)
  for (const spacing of [
    Math.round(size * 0.028),
    Math.round(size * 0.02),
    Math.round(size * 0.014),
  ]) {
    for (const index of ranked) {
      if (human >= towns_target) {
        break
      }
      if (!buildable(index) || centres.some(centre => chebyshev(centre, index) < spacing)) {
        continue
      }
      centres.push(index)
      const radius = 1.8 + random() * 2.8
      disk(index, radius, (cell, distance) => {
        if (buildable(cell) || cell === index) {
          make(cell, T.ruins)
          if (distance <= 1.5) {
            features[cell] |= FEATURE_BITS.underground
          }
        }
      })
    }
  }

  buildRoads({
    size,
    terrain,
    features,
    centres,
    megacities,
  })

  // Dams below the largest reservoirs.
  const lakes = components(size, index => terrain[index] === T.lake, true)
  const dam_count = Math.max(2, Math.round(land / 18000))
  const outlets: { size: number, cell: number }[] = []
  const seen = new Set<number>()
  for (let index = 0; index < total; index += 1) {
    const label = lakes.labels[index]
    const next = hydrology.receiver[index]
    if (label < 0 || seen.has(label) || next < 0 || terrain[next] === T.lake) {
      continue
    }
    if (lakes.sizes[label] >= 20 && (features[next] & FEATURE_BITS.river)) {
      seen.add(label)
      outlets.push({
        size: lakes.sizes[label],
        cell: next,
      })
    }
  }
  outlets.sort((a, b) => b.size - a.size).slice(0, dam_count).forEach(outlet => {
    features[outlet.cell] |= FEATURE_BITS.dam
  })

  // Data-centre fields: flat, near a river and a road (they needed water to cool).
  const road_distance = distanceFrom(size, index => (features[index] & FEATURE_BITS.road) !== 0, 6)
  const datacenter_target = human + land * DATACENTER_SHARE
  const fields: number[] = []
  const candidates = Array.from({ length: total }, (_, index) => index)
    .filter(index => OPEN_TERRAINS.has(terrain[index]) && slope[index] <= 4 && river_distance[index] <= 4 && road_distance[index] <= 4)
  for (let attempt = 0; attempt < candidates.length * 2; attempt += 1) {
    if (human >= datacenter_target) {
      break
    }
    const index = candidates[Math.floor(random() * candidates.length)]
    if (!OPEN_TERRAINS.has(terrain[index]) || fields.some(field => chebyshev(field, index) < 10)) {
      continue
    }
    fields.push(index)
    const width = 4 + Math.floor(random() * 5)
    const height = 3 + Math.floor(random() * 4)
    const x0 = (index % size) - Math.floor(width / 2)
    const y0 = Math.floor(index / size) - Math.floor(height / 2)
    for (let y = y0; y < y0 + height; y += 1) {
      for (let x = x0; x < x0 + width; x += 1) {
        if (x < 0 || y < 0 || x >= size || y >= size) {
          continue
        }
        const cell = y * size + x
        if (OPEN_TERRAINS.has(terrain[cell]) && slope[cell] <= 6) {
          make(cell, T.datacenter)
        }
      }
    }
  }
}

/**
 * Roads between the settlements: a spanning tree (each settlement to its nearest already linked one) plus the two
 * nearest neighbours of each megacity, every link following the cheapest road-building path. Reusing a road is
 * cheap, so roads merge into a network. A `bridge` marks each crossing of a river.
 */
const buildRoads = ({
  size,
  terrain,
  features,
  centres,
  megacities,
}: {
  size: number
  terrain: Uint8Array
  features: Uint8Array
  centres: number[]
  megacities: number
}): void => {
  if (centres.length < 2) {
    return
  }
  const position = (index: number) => [
    index % size,
    Math.floor(index / size),
  ]
  const distance = (a: number, b: number) => {
    const [
      ax,
      ay,
    ] = position(a)
    const [
      bx,
      by,
    ] = position(b)
    return Math.hypot(ax - bx, ay - by)
  }
  const links: [number, number][] = []
  const linked = [ centres[0] ]
  const rest = centres.slice(1)
  while (rest.length > 0) {
    let best = {
      from: linked[0],
      to: 0,
      length: Infinity,
    }
    rest.forEach((candidate, slot) => {
      for (const from of linked) {
        const length = distance(from, candidate)
        if (length < best.length) {
          best = {
            from,
            to: slot,
            length,
          }
        }
      }
    })
    const [ next ] = rest.splice(best.to, 1)
    links.push([
      best.from,
      next,
    ])
    linked.push(next)
  }
  for (let index = 0; index < megacities; index += 1) {
    centres.slice(0, megacities)
      .filter(other => other !== centres[index])
      .sort((a, b) => distance(centres[index], a) - distance(centres[index], b))
      .slice(0, 2)
      .forEach(other => links.push([
        centres[index],
        other,
      ]))
  }

  const total = size * size
  const cost = new Float64Array(total)
  const came_from = new Int32Array(total)
  const stamp = new Int32Array(total)
  const heap = new CellHeap(4096)
  let generation = 0
  const stepCost = (index: number) => {
    const base = ROAD_COST_BY_INDEX[terrain[index]]
    if (!Number.isFinite(base)) {
      return Infinity
    }
    if (features[index] & FEATURE_BITS.road) {
      return base * EXISTING_ROAD_FACTOR
    }
    return base + ((features[index] & FEATURE_BITS.river) ? RIVER_ROAD_COST : 0)
  }
  for (const [
    from,
    to,
  ] of links) {
    generation += 1
    heap.clear()
    stamp[from] = generation
    cost[from] = 0
    came_from[from] = -1
    heap.push(from, 0)
    const [
      tx,
      ty,
    ] = position(to)
    let found = false
    while (heap.size > 0) {
      const index = heap.pop()
      if (index === to) {
        found = true
        break
      }
      for (let direction = 0; direction < 8; direction += 1) {
        const neighbour = neighbourIndex(size, index, direction)
        if (neighbour < 0) {
          continue
        }
        const step = stepCost(neighbour)
        if (!Number.isFinite(step)) {
          continue
        }
        const next = cost[index] + step * (direction % 2 === 1 ? 1.414 : 1)
        if (stamp[neighbour] !== generation || next < cost[neighbour]) {
          stamp[neighbour] = generation
          cost[neighbour] = next
          came_from[neighbour] = index
          const nx = neighbour % size
          const ny = Math.floor(neighbour / size)
          const dx = Math.abs(nx - tx)
          const dy = Math.abs(ny - ty)
          heap.push(neighbour, next + (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * 0.9)
        }
      }
    }
    if (!found) {
      continue
    }
    for (let index = to; index >= 0; index = came_from[index]) {
      features[index] |= FEATURE_BITS.road
      if (features[index] & FEATURE_BITS.river) {
        features[index] |= FEATURE_BITS.bridge
      }
      if (index === from) {
        break
      }
    }
  }
}
