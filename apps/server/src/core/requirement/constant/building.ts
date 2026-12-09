import { BuildingCode } from '#core/building/constant/code'
import { RequirementValue } from '#core/requirement/value/requirement'
import { TechnologyCode } from '#core/technology/constant/code'

export const BuildingRequirement: Record<BuildingCode, RequirementValue> = {
  [BuildingCode.MUSHROOM_FARM]: {
    buildings: [],
    technologies: []
  },
  [BuildingCode.MUSHROOM_WAREHOUSE]: {
    buildings: [],
    technologies: []
  },
  [BuildingCode.RECYCLING_PLANT]: {
    buildings: [],
    technologies: []
  },
  [BuildingCode.PLASTIC_WAREHOUSE]: {
    buildings: [],
    technologies: []
  },
  [BuildingCode.RESEARCH_LAB]: {
    buildings: [],
    technologies: []
  },
  [BuildingCode.CLONING_FACTORY]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 2
      }
    ]
  },
  [BuildingCode.SOLAR_PANEL]: {
    buildings: [],
    technologies: []
  },
  [BuildingCode.CENTRAL_INDUCTOR]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 5
      }
    ]
  },
  [BuildingCode.COMMAND_CENTER]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 2
      }
    ]
  },
  [BuildingCode.UNDERGROUND_SHELTER]: {
    buildings: [],
    technologies: []
  },
  [BuildingCode.CITY_WALL]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 2
      }
    ]
  },
  // Slice 077: the Réfectoire.
  [BuildingCode.REFECTORY]: {
    buildings: [
      {
        code: BuildingCode.COMMAND_CENTER,
        level: 1
      },
      {
        code: BuildingCode.MUSHROOM_FARM,
        level: 5
      }
    ],
    technologies: []
  },
  // Slice 074: the Agrandissement.
  [BuildingCode.CITY_EXTENSION]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 8
      }
    ]
  },
  [BuildingCode.WATER_PURIFIER]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 3
      }
    ]
  },
  [BuildingCode.TRADING_POST]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 2
      }
    ]
  },
  // Slice 050: the Reliquaire.
  [BuildingCode.RELIQUARY]: {
    buildings: [
      {
        code: BuildingCode.RESEARCH_LAB,
        level: 5
      },
      {
        code: BuildingCode.CENTRAL_INDUCTOR,
        level: 3
      }
    ],
    technologies: []
  },
  // Slice 060: the Station de terraformation needs plasma production.
  [BuildingCode.TERRAFORMING_STATION]: {
    buildings: [
      {
        code: BuildingCode.CENTRAL_INDUCTOR,
        level: 5
      }
    ],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 6
      }
    ]
  },
  // Guild exclusives (slice 056): guild membership is checked on top (`GUILD_BUILDINGS`).
  [BuildingCode.BUILDERS_WORKSHOP]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 3
      }
    ]
  },
  [BuildingCode.SCHOLARS_LIBRARY]: {
    buildings: [
      {
        code: BuildingCode.RESEARCH_LAB,
        level: 3
      }
    ],
    technologies: []
  },
  [BuildingCode.MERCHANTS_HOUSE]: {
    buildings: [
      {
        code: BuildingCode.TRADING_POST,
        level: 1
      }
    ],
    technologies: []
  },
  [BuildingCode.HAULERS_RELAY]: {
    buildings: [
      {
        code: BuildingCode.COMMAND_CENTER,
        level: 1
      }
    ],
    technologies: []
  },
  [BuildingCode.ARMY_BARRACKS]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [BuildingCode.WARDENS_REPAIR]: {
    buildings: [
      {
        code: BuildingCode.CITY_WALL,
        level: 1
      }
    ],
    technologies: []
  },
  [BuildingCode.DIGGERS_MAPPER]: {
    buildings: [
      {
        code: BuildingCode.RESEARCH_LAB,
        level: 2
      }
    ],
    technologies: []
  },
  [BuildingCode.SHADOWS_DEN]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ESPIONAGE,
        level: 1
      }
    ]
  },
  // Slice 076: the Coupole antiradiations.
  [BuildingCode.RADIATION_DOME]: {
    buildings: [],
    technologies: [
      {
        code: TechnologyCode.ARCHITECTURE,
        level: 4
      },
      {
        code: TechnologyCode.METEOROLOGY,
        level: 1
      }
    ]
  },
}
