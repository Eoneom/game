import { BuildingCode } from '#core/building/constant/code'
import { isBelowMaxLevel } from '#core/building/constant/max-level'
import { RequirementService } from '#core/requirement/service'
import type { RequirementValue } from '#core/requirement/value/requirement'
import { TechnologyCode } from '#core/technology/constant/code'
import type { TroopCode } from '#core/troop/constant/code'

/** One missing level of a requirement chain (slice 058 §1). */
type ChainItem =
  | { kind: 'building', code: BuildingCode, level: number }
  | { kind: 'technology', code: TechnologyCode, level: number }

export type ChainLevels = {
  building: Partial<Record<BuildingCode, number>>
  technology: Partial<Record<TechnologyCode, number>>
}

export type ChainTarget =
  | { kind: 'building', code: BuildingCode, level: number }
  | { kind: 'technology', code: TechnologyCode, level: number }
  | { kind: 'troop', code: TroopCode }

const cloneLevels = (levels: ChainLevels): ChainLevels => ({
  building: { ...levels.building },
  technology: { ...levels.technology },
})

/**
 * The missing levels to reach `target` from `levels`, requirements first, one entry per level (« cloning factory
 * 3 … 9 »). Building levels are the city's, technology levels the empire's; the research lab offset of a technology
 * level (014) is applied per level.
 */
export function requirementChain(target: ChainTarget, levels: ChainLevels): ChainItem[] {
  const simulated = cloneLevels(levels)
  const items: ChainItem[] = []

  const addRequirement = (requirement: RequirementValue): void => {
    for (const building of requirement.buildings) {
      addBuilding(building.code, building.level)
    }
    for (const technology of requirement.technologies) {
      addTechnology(technology.code, technology.level)
    }
  }

  const addBuilding = (code: BuildingCode, level: number): void => {
    const current = simulated.building[code] ?? 0
    if (current >= level) {
      return
    }
    addRequirement(RequirementService.getBuildingRequirement({ building_code: code }))
    for (let next = current + 1; next <= level; next += 1) {
      items.push({
        kind: 'building',
        code,
        level: next,
      })
    }
    simulated.building[code] = level
  }

  const addTechnology = (code: TechnologyCode, level: number): void => {
    for (let next = (simulated.technology[code] ?? 0) + 1; next <= level; next += 1) {
      addRequirement(RequirementService.getTechnologyRequirement({
        technology_code: code,
        technology_level: next - 1,
      }))
      items.push({
        kind: 'technology',
        code,
        level: next,
      })
      simulated.technology[code] = next
    }
  }

  if (target.kind === 'building') {
    addBuilding(target.code, target.level)
  } else if (target.kind === 'technology') {
    addTechnology(target.code, target.level)
  } else {
    addRequirement(RequirementService.getTroopRequirement({ troop_code: target.code }))
  }
  return items
}

/** Whether the requirements of this chain item are met by `levels` (the 014 checks, without throwing). */
export function isChainItemStartable(item: ChainItem, levels: ChainLevels): boolean {
  if (item.kind === 'building' && !isBelowMaxLevel(item.code, item.level - 1)) {
    return false
  }
  const requirement = item.kind === 'building'
    ? RequirementService.getBuildingRequirement({ building_code: item.code })
    : RequirementService.getTechnologyRequirement({
      technology_code: item.code,
      technology_level: item.level - 1,
    })
  return isRequirementMet(requirement, levels)
}

export function isRequirementMet(requirement: RequirementValue, levels: ChainLevels): boolean {
  return requirement.buildings.every(building => (levels.building[building.code] ?? 0) >= building.level)
    && requirement.technologies.every(technology => (levels.technology[technology.code] ?? 0) >= technology.level)
}

export function isTroopUnlocked(code: TroopCode, levels: ChainLevels): boolean {
  return isRequirementMet(RequirementService.getTroopRequirement({ troop_code: code }), levels)
}

/** Admin label of a chain item: `[b:code] 3` / `[t:code] 2` tokens, translated by the web admin. */
export function chainItemLabel(item: ChainItem): string {
  return item.kind === 'building'
    ? `[b:${item.code}] ${item.level}`
    : `[t:${item.code}] ${item.level}`
}
