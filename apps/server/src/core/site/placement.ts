import type {
  AnchorDirection,
  AnchorRule,
  SiteTerrainRule,
  SiteTypeDefinition,
} from '#content/exploration/schema'
import {
  SITE_MIN_CITY_DISTANCE,
  SITE_MIN_SPACING,
  type SiteTier,
} from '#core/site/constant/rules'
import type { SiteTypeCode } from '#core/site/constant/type'
import type { CellEntity } from '#core/world/cell/entity'
import { WORLD_SIZE } from '#core/world/constant/size'
import { Terrain } from '#core/world/value/terrain'
import type { Coordinates } from '#core/world/value/coordinates'

/** Any uniform random source: the crypto one in production, a seeded stream for private sites and tests. */
interface RandomInt {
  next(): number
  int(min: number, max: number): number
}

const manhattan = (a: Coordinates, b: Coordinates) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const chebyshev = (a: Coordinates, b: Coordinates) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

/**
 * The world as the site placement sees it (slice 049): terrain, settlements and sites on a grid, updated as sites are
 * added so a batch of spawns respects its own spacing.
 */
export class SiteWorld {
  private readonly by_index: (CellEntity | undefined)[]
  private readonly occupied = new Set<number>()
  private readonly near_city = new Set<number>()
  private readonly near_city_1 = new Set<number>()
  private readonly near_public = new Set<number>()
  private readonly shore = new Set<number>()
  readonly size: number

  constructor({
    cells,
    city_coordinates,
    outpost_coordinates,
    site_coordinates,
    public_site_coordinates,
    size = WORLD_SIZE,
  }: {
    cells: CellEntity[]
    city_coordinates: Coordinates[]
    outpost_coordinates: Coordinates[]
    /** Every site of any kind (occupancy). */
    site_coordinates: Coordinates[]
    /** Active public sites (spacing). */
    public_site_coordinates: Coordinates[]
    size?: number
  }) {
    this.size = size
    this.by_index = new Array(size * size)
    for (const cell of cells) {
      const index = this.indexOf(cell.coordinates)
      if (index !== null) {
        this.by_index[index] = cell
      }
    }
    for (const cell of cells) {
      if (cell.terrain === Terrain.LAKE) {
        continue
      }
      const {
        x, y 
      } = cell.coordinates
      let shore = false
      for (let dy = -1; dy <= 1 && !shore; dy += 1) {
        for (let dx = -1; dx <= 1 && !shore; dx += 1) {
          shore = (dx !== 0 || dy !== 0) && this.cellAt({
            x: x + dx,
            y: y + dy,
          })?.terrain === Terrain.LAKE
        }
      }
      if (shore) {
        this.shore.add(this.indexOf(cell.coordinates) as number)
      }
    }
    for (const city of city_coordinates) {
      this.occupy(city)
      this.markAround(city, SITE_MIN_CITY_DISTANCE, this.near_city, chebyshev)
      this.markAround(city, 1, this.near_city_1, chebyshev)
    }
    for (const outpost of outpost_coordinates) {
      this.occupy(outpost)
    }
    for (const site of site_coordinates) {
      this.occupy(site)
    }
    for (const site of public_site_coordinates) {
      this.markAround(site, SITE_MIN_SPACING - 1, this.near_public, manhattan)
    }
  }

  private indexOf({
    x, y 
  }: Coordinates): number | null {
    if (x < 1 || y < 1 || x > this.size || y > this.size) {
      return null
    }
    return (y - 1) * this.size + (x - 1)
  }

  private markAround(center: Coordinates, radius: number, set: Set<number>, distance: typeof manhattan): void {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const point = {
          x: center.x + dx,
          y: center.y + dy,
        }
        const index = this.indexOf(point)
        if (index !== null && distance(center, point) <= radius) {
          set.add(index)
        }
      }
    }
  }

  private occupy(coordinates: Coordinates): void {
    const index = this.indexOf(coordinates)
    if (index !== null) {
      this.occupied.add(index)
    }
  }

  cellAt(coordinates: Coordinates): CellEntity | undefined {
    const index = this.indexOf(coordinates)
    return index === null ? undefined : this.by_index[index]
  }

  cells(): CellEntity[] {
    return this.by_index.filter((cell): cell is CellEntity => cell !== undefined)
  }

  isFree(coordinates: Coordinates): boolean {
    const index = this.indexOf(coordinates)
    return index !== null && !this.occupied.has(index) && this.by_index[index] !== undefined
  }

  /** Sites stand on passable cells only (slice 055 §5); `match` rules by terrain, feature or lake shore (§9). */
  matchesTerrain(cell: CellEntity, rule: SiteTerrainRule): boolean {
    if (!cell.isPassable()) {
      return false
    }
    switch (rule.kind) {
    case 'any':
      return true
    case 'match':
      return rule.terrains.includes(cell.terrain)
        || (rule.features ?? []).some(feature => cell.hasFeature(feature))
        || (rule.lake_shore === true && this.shore.has(this.indexOf(cell.coordinates) as number))
    }
  }

  /** Free, terrain allowed, no city within 2 cells, ≥ 4 cells from every public site. */
  isPublicCandidate(cell: CellEntity, rule: SiteTerrainRule): boolean {
    const index = this.indexOf(cell.coordinates) as number
    return !this.occupied.has(index)
      && !this.near_city.has(index)
      && !this.near_public.has(index)
      && this.matchesTerrain(cell, rule)
  }

  /** Free, passable (slice 055) and no city within 1 cell (private sites, dig sites). */
  isPrivateCandidate(cell: CellEntity): boolean {
    const index = this.indexOf(cell.coordinates) as number
    return !this.occupied.has(index) && !this.near_city_1.has(index) && cell.isPassable()
  }

  addSite(coordinates: Coordinates, is_public: boolean): void {
    this.occupy(coordinates)
    if (is_public) {
      this.markAround(coordinates, SITE_MIN_SPACING - 1, this.near_public, manhattan)
    }
  }
}

export interface SpawnRegion {
  center: Coordinates
  /** Chebyshev radius. */
  radius: number
}

interface PlannedSpawn {
  type: SiteTypeCode
  cell: CellEntity
  tier: SiteTier
}

const inRegion = (cell: CellEntity, region?: SpawnRegion) => !region || chebyshev(cell.coordinates, region.center) <= region.radius

const pickTier = (type: SiteTypeDefinition, random: RandomInt): SiteTier => {
  const total = type.tier_weights.reduce((sum, weight) => sum + weight, 0)
  let roll = random.next() * total
  for (let index = 0; index < 3; index += 1) {
    roll -= type.tier_weights[index]
    if (roll < 0) {
      return (index + 1) as SiteTier
    }
  }
  return type.tier_weights[2] > 0 ? 3 : type.tier_weights[1] > 0 ? 2 : 1
}

/**
 * Plans up to `count` public sites (slice 049 « Spawn rules »): a weighted type among those with a free cell left
 * (`only_type` forces one), a uniform cell, a weighted tier. Fewer when no cell qualifies. Updates `world`.
 */
export const planPublicSpawns = ({
  world,
  types,
  count,
  random,
  region,
  only_type,
  tier,
}: {
  world: SiteWorld
  types: SiteTypeDefinition[]
  count: number
  random: RandomInt
  region?: SpawnRegion
  only_type?: SiteTypeCode
  tier?: SiteTier
}): PlannedSpawn[] => {
  const planned: PlannedSpawn[] = []
  const cells = world.cells().filter(cell => inRegion(cell, region))
  // Candidates per type, drawn by a lazy shuffle: a batch only adds constraints, so a cell found invalid is dropped
  // for good, and the 160 000 cells are not filtered again for each spawn (slice 055).
  const pools = types
    .filter(type => !only_type || type.code === only_type)
    .map(type => ({
      type,
      candidates: cells.filter(cell => world.isPublicCandidate(cell, type.terrain)),
      next: 0,
      drawn: false,
    }))
  /** A uniform valid candidate of the pool, kept at `next` until it is used or becomes invalid. */
  const firstValid = (pool: typeof pools[number]): CellEntity | null => {
    while (pool.next < pool.candidates.length) {
      if (!pool.drawn) {
        const swap = random.int(pool.next, pool.candidates.length - 1)
        const kept = pool.candidates[pool.next]
        pool.candidates[pool.next] = pool.candidates[swap]
        pool.candidates[swap] = kept
        pool.drawn = true
      }
      const cell = pool.candidates[pool.next]
      if (world.isPublicCandidate(cell, pool.type.terrain)) {
        return cell
      }
      pool.next += 1
      pool.drawn = false
    }
    return null
  }
  for (let index = 0; index < count; index += 1) {
    const options = pools
      .map(pool => ({
        pool,
        type: pool.type,
        cell: firstValid(pool),
      }))
      .filter((option): option is { pool: typeof pools[number], type: SiteTypeDefinition, cell: CellEntity } => option.cell !== null)
    const total = options.reduce((sum, option) => sum + option.type.spawn_weight, 0)
    if (options.length === 0 || total <= 0) {
      break
    }
    let roll = random.next() * total
    let chosen = options[options.length - 1]
    for (const option of options) {
      roll -= option.type.spawn_weight
      if (roll < 0) {
        chosen = option
        break
      }
    }
    const cell = chosen.cell
    chosen.pool.next += 1
    chosen.pool.drawn = false
    world.addSite(cell.coordinates, true)
    planned.push({
      type: chosen.type.code,
      cell,
      tier: tier ?? pickTier(chosen.type, random),
    })
  }
  return planned
}

const DIRECTION_ANGLE: Record<AnchorDirection, number> = {
  e: 0,
  ne: 45,
  n: 90,
  nw: 135,
  w: 180,
  sw: 225,
  s: 270,
  se: 315,
}

/** Map angle in degrees: x grows east, y grows north (the web map draws row 100 at the top). */
const angleOf = (from: Coordinates, to: Coordinates) => ((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI + 360) % 360

const inCone = (from: Coordinates, to: Coordinates, direction: AnchorDirection) => {
  const delta = Math.abs(angleOf(from, to) - DIRECTION_ANGLE[direction])
  return Math.min(delta, 360 - delta) <= 45
}

/** The 8-way direction from one point to another. */
export const directionTo = (from: Coordinates, to: Coordinates): AnchorDirection => {
  const angle = angleOf(from, to)
  const order: AnchorDirection[] = [
    'e',
    'ne',
    'n',
    'nw',
    'w',
    'sw',
    's',
    'se',
  ]
  return order[Math.round(angle / 45) % 8]
}

/**
 * Cell of a private chain site (slice 049 « Private site location »): Manhattan ring around the origin, terrain,
 * free, no city within 1 cell, optional 90° cone. Widens the ring by 3 up to 3 times, then drops the direction, then
 * the terrain. `null` when the world is full.
 */
export const placeAnchoredSite = ({
  world,
  origin,
  anchor,
  random,
}: {
  world: SiteWorld
  origin: Coordinates
  anchor: AnchorRule
  random: RandomInt
}): CellEntity | null => {
  const attempts: { widen: number, direction: boolean, terrain: boolean }[] = []
  for (let widen = 0; widen <= 3; widen += 1) {
    attempts.push({
      widen,
      direction: true,
      terrain: true,
    })
  }
  attempts.push({
    widen: 3,
    direction: false,
    terrain: true,
  })
  attempts.push({
    widen: 3,
    direction: false,
    terrain: false,
  })
  for (const attempt of attempts) {
    const min = Math.max(1, anchor.distance[0] - attempt.widen * 3)
    const max = anchor.distance[1] + attempt.widen * 3
    const candidates = world.cells().filter(cell => {
      const distance = manhattan(origin, cell.coordinates)
      return distance >= min && distance <= max
        && world.isPrivateCandidate(cell)
        && (!attempt.terrain || !anchor.terrain || anchor.terrain.includes(cell.terrain))
        && (!attempt.direction || !anchor.direction || inCone(origin, cell.coordinates, anchor.direction))
    })
    if (candidates.length > 0) {
      return candidates[random.int(0, candidates.length - 1)]
    }
  }
  return null
}

/** Nearest free cell by growing rings (same terrain first within a ring), for relocated private sites. */
export const nearestFreeCell = ({
  world,
  from,
  terrain,
}: {
  world: SiteWorld
  from: Coordinates
  terrain: Terrain
}): CellEntity | null => {
  for (let radius = 1; radius <= world.size; radius += 1) {
    const ring: CellEntity[] = []
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) {
          continue
        }
        const cell = world.cellAt({
          x: from.x + dx,
          y: from.y + dy,
        })
        if (cell && world.isPrivateCandidate(cell)) {
          ring.push(cell)
        }
      }
    }
    if (ring.length > 0) {
      const sorted = [ ...ring ].sort((a, b) => manhattan(from, a.coordinates) - manhattan(from, b.coordinates))
      return sorted.find(cell => cell.terrain === terrain) ?? sorted[0]
    }
  }
  return null
}

/**
 * Site rules without any candidate cell on this world (slice 055 §9): a public site type whose terrain rule matches
 * no passable cell, or a chain step whose anchor terrains exist nowhere. The boot refuses such a world.
 */
export const siteRuleProblems = ({
  world,
  site_types,
  chains,
}: {
  world: SiteWorld
  site_types: SiteTypeDefinition[]
  chains: { id: string, steps: { step: number, anchor?: AnchorRule }[] }[]
}): string[] => {
  const cells = world.cells()
  const problems: string[] = []
  for (const type of site_types) {
    if (!cells.some(cell => world.matchesTerrain(cell, type.terrain))) {
      problems.push(`site type ${type.code}: no cell matches its terrain rule`)
    }
  }
  const terrains = new Set(cells.filter(cell => cell.isPassable()).map(cell => cell.terrain))
  for (const chain of chains) {
    for (const step of chain.steps) {
      const accepted = step.anchor?.terrain
      if (accepted && !accepted.some(terrain => terrains.has(terrain))) {
        problems.push(`chain ${chain.id} step ${step.step}: no passable cell of ${accepted.join(', ')}`)
      }
    }
  }
  return problems
}
