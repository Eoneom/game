import { BuildingCode } from '#core/building/constant/code'
import { LevelCosts } from '#core/pricing/value/level'

export const ARCHITECTURE_REDUCTION_PER_LEVEL = 10

export const building_costs: Record<BuildingCode, LevelCosts> = {
  [BuildingCode.RECYCLING_PLANT]: {
    plastic: {
      base: 100,
      multiplier: 1.55
    },
    mushroom: {
      base: 50,
      multiplier: 1.4
    },
    duration: {
      base: 12,
      multiplier: 1.6
    }
  },
  [BuildingCode.PLASTIC_WAREHOUSE]: {
    plastic: {
      base: 125,
      multiplier: 2.1
    },
    mushroom: {
      base: 125,
      multiplier: 2.1
    },
    duration: {
      base: 23,
      multiplier: 1.85
    }
  },
  [BuildingCode.MUSHROOM_FARM]: {
    plastic: {
      base: 50,
      multiplier: 1.4
    },
    mushroom: {
      base: 100,
      multiplier: 1.55,
    },
    duration: {
      base: 12,
      multiplier: 1.6
    }
  },
  [BuildingCode.MUSHROOM_WAREHOUSE]: {
    plastic: {
      base: 125,
      multiplier: 2.1
    },
    mushroom: {
      base: 125,
      multiplier: 2.1
    },
    duration: {
      base: 23,
      multiplier: 1.85
    }
  },
  [BuildingCode.RESEARCH_LAB]: {
    plastic: {
      base: 3000,
      multiplier: 1.45
    },
    mushroom: {
      base: 3000,
      multiplier: 1.45,
    },
    duration: {
      base: 8,
      multiplier: 1.95
    }
  },
  [BuildingCode.CLONING_FACTORY]: {
    plastic: {
      base: 7000,
      multiplier: 1.35
    },
    mushroom: {
      base: 6000,
      multiplier: 1.25
    },
    duration: {
      base: 75,
      multiplier: 1.65
    }
  },
  [BuildingCode.SOLAR_PANEL]: {
    plastic: {
      base: 50,
      multiplier: 1.4
    },
    mushroom: {
      base: 100,
      multiplier: 1.55
    },
    duration: {
      base: 23,
      multiplier: 2.1
    }
  },
  [BuildingCode.CENTRAL_INDUCTOR]: {
    plastic: {
      base: 2000,
      multiplier: 1.45
    },
    mushroom: {
      base: 2000,
      multiplier: 1.45
    },
    duration: {
      base: 10,
      multiplier: 1.95
    }
  },
  [BuildingCode.COMMAND_CENTER]: {
    plastic: {
      base: 2000,
      multiplier: 1.8
    },
    mushroom: {
      base: 1500,
      multiplier: 1.8
    },
    duration: {
      base: 180,
      multiplier: 1.7
    }
  },
  [BuildingCode.UNDERGROUND_SHELTER]: {
    plastic: {
      base: 600,
      multiplier: 1.7
    },
    mushroom: {
      base: 600,
      multiplier: 1.7
    },
    duration: {
      base: 60,
      multiplier: 1.6
    }
  },
  [BuildingCode.CITY_WALL]: {
    plastic: {
      base: 1500,
      multiplier: 1.7
    },
    mushroom: {
      base: 1000,
      multiplier: 1.7
    },
    duration: {
      base: 150,
      multiplier: 1.7
    }
  },
  // Slice 074: the Agrandissement, ×3 per level, max level 6 (`BUILDING_MAX_LEVEL`); no plasma, no water.
  // Slice 077: the Réfectoire.
  [BuildingCode.REFECTORY]: {
    plastic: {
      base: 1500,
      multiplier: 1.6
    },
    mushroom: {
      base: 2500,
      multiplier: 1.6
    },
    duration: {
      base: 60,
      multiplier: 1.6
    }
  },
  [BuildingCode.CITY_EXTENSION]: {
    plastic: {
      base: 5_000_000,
      multiplier: 3
    },
    mushroom: {
      base: 5_000_000,
      multiplier: 3
    },
    duration: {
      base: 43_200,
      multiplier: 2
    }
  },
  [BuildingCode.WATER_PURIFIER]: {
    plastic: {
      base: 2500,
      multiplier: 1.7
    },
    mushroom: {
      base: 2000,
      multiplier: 1.7
    },
    duration: {
      base: 200,
      multiplier: 1.7
    }
  },
  [BuildingCode.TRADING_POST]: {
    plastic: {
      base: 1500,
      multiplier: 1.8
    },
    mushroom: {
      base: 1500,
      multiplier: 1.8
    },
    duration: {
      base: 150,
      multiplier: 1.8
    }
  },
  // Slice 050: the Reliquaire, max level 5 (`BUILDING_MAX_LEVEL`).
  [BuildingCode.RELIQUARY]: {
    plastic: {
      base: 6000,
      multiplier: 1.9
    },
    mushroom: {
      base: 5000,
      multiplier: 1.9
    },
    plasma: {
      base: 800,
      multiplier: 1.9
    },
    duration: {
      base: 900,
      multiplier: 1.8
    }
  },
  // Slice 060: the Station de terraformation, max level 10, plasma from level 1.
  [BuildingCode.TERRAFORMING_STATION]: {
    plastic: {
      base: 30000,
      multiplier: 1.8
    },
    mushroom: {
      base: 30000,
      multiplier: 1.8
    },
    plasma: {
      base: 8000,
      multiplier: 1.8
    },
    duration: {
      base: 2400,
      multiplier: 1.8
    }
  },
  // Guild exclusives (slice 056), capped by `GUILD_MAX_LEVEL`.
  [BuildingCode.BUILDERS_WORKSHOP]: {
    plastic: {
      base: 4000,
      multiplier: 1.9
    },
    mushroom: {
      base: 4000,
      multiplier: 1.9
    },
    plasma: {
      base: 500,
      multiplier: 1.9
    },
    duration: {
      base: 900,
      multiplier: 1.8
    }
  },
  [BuildingCode.SCHOLARS_LIBRARY]: {
    plastic: {
      base: 2500,
      multiplier: 1.7
    },
    mushroom: {
      base: 3000,
      multiplier: 1.7
    },
    plasma: {
      base: 200,
      multiplier: 1.7
    },
    duration: {
      base: 600,
      multiplier: 1.6
    }
  },
  [BuildingCode.MERCHANTS_HOUSE]: {
    plastic: {
      base: 3000,
      multiplier: 1.7
    },
    mushroom: {
      base: 3000,
      multiplier: 1.7
    },
    duration: {
      base: 600,
      multiplier: 1.6
    }
  },
  [BuildingCode.HAULERS_RELAY]: {
    plastic: {
      base: 2000,
      multiplier: 1.8
    },
    mushroom: {
      base: 1500,
      multiplier: 1.8
    },
    duration: {
      base: 500,
      multiplier: 1.7
    }
  },
  [BuildingCode.ARMY_BARRACKS]: {
    plastic: {
      base: 3000,
      multiplier: 1.7
    },
    mushroom: {
      base: 2500,
      multiplier: 1.7
    },
    plasma: {
      base: 300,
      multiplier: 1.7
    },
    duration: {
      base: 600,
      multiplier: 1.6
    }
  },
  [BuildingCode.WARDENS_REPAIR]: {
    plastic: {
      base: 2500,
      multiplier: 1.7
    },
    mushroom: {
      base: 2500,
      multiplier: 1.7
    },
    plasma: {
      base: 300,
      multiplier: 1.7
    },
    duration: {
      base: 600,
      multiplier: 1.6
    }
  },
  [BuildingCode.DIGGERS_MAPPER]: {
    plastic: {
      base: 2000,
      multiplier: 1.8
    },
    mushroom: {
      base: 2500,
      multiplier: 1.8
    },
    duration: {
      base: 600,
      multiplier: 1.7
    }
  },
  [BuildingCode.SHADOWS_DEN]: {
    plastic: {
      base: 2500,
      multiplier: 1.8
    },
    mushroom: {
      base: 2000,
      multiplier: 1.8
    },
    plasma: {
      base: 300,
      multiplier: 1.8
    },
    duration: {
      base: 600,
      multiplier: 1.7
    }
  },
  // Slice 076: the Coupole antiradiations, ×2 per level, max level 5 (`BUILDING_MAX_LEVEL`).
  [BuildingCode.RADIATION_DOME]: {
    plastic: {
      base: 6000,
      multiplier: 2
    },
    mushroom: {
      base: 6000,
      multiplier: 2
    },
    plasma: {
      base: 600,
      multiplier: 2
    },
    duration: {
      base: 1800,
      multiplier: 2
    }
  },
}
