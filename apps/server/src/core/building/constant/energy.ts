import { BuildingCode } from '#core/building/constant/code'

interface Energy {
  base: number
  multiplier: number
}

export const building_energy: Record<BuildingCode.SOLAR_PANEL, Energy> = {
  [BuildingCode.SOLAR_PANEL]: {
    // Level-1 supply must cover mushroom + recycling consumption (20+20) at min cell solar coefficient (0.5).
    base: 80,
    multiplier: 1.5
  }
}

/** Every other building, the Enceinte and the Agrandissement (slice 074) among them, consumes no energy. */
export type ConsumingBuildingCode =
  | BuildingCode.RECYCLING_PLANT
  | BuildingCode.MUSHROOM_FARM
  | BuildingCode.CENTRAL_INDUCTOR
  | BuildingCode.RESEARCH_LAB
  | BuildingCode.CLONING_FACTORY
  | BuildingCode.COMMAND_CENTER
  | BuildingCode.WATER_PURIFIER
  | BuildingCode.RELIQUARY

export const building_energy_consumption: Record<ConsumingBuildingCode, Energy> = {
  [BuildingCode.RECYCLING_PLANT]: {
    base: 20,
    multiplier: 1.15
  },
  [BuildingCode.MUSHROOM_FARM]: {
    base: 20,
    multiplier: 1.20
  },
  [BuildingCode.CENTRAL_INDUCTOR]: {
    base: 180,
    multiplier: 1.25
  },
  [BuildingCode.RESEARCH_LAB]: {
    base: 60,
    multiplier: 1.30
  },
  [BuildingCode.CLONING_FACTORY]: {
    base: 100,
    multiplier: 1.25
  },
  [BuildingCode.COMMAND_CENTER]: {
    base: 30,
    multiplier: 1.2
  },
  [BuildingCode.WATER_PURIFIER]: {
    base: 40,
    multiplier: 1.25
  },
  [BuildingCode.RELIQUARY]: {
    base: 40,
    multiplier: 1.25
  }
}

export const SOLAR_EFFICIENCY_MULTIPLIER_PER_LEVEL = 1.15
