import { BuildingCode } from '#core/building/constant/code'
import { RequirementValue } from '#core/requirement/value/requirement'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

export const TroopRequirement: Record<TroopCode, RequirementValue> = {
  [TroopCode.EXPLORER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.SETTLER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 9
      }
    ],
    technologies: []
  },
  [TroopCode.LIGHT_TRANSPORTER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.FARMER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      }
    ],
    technologies: []
  },
  [TroopCode.RECYCLER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      }
    ],
    technologies: []
  },
  [TroopCode.SEEKER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.ASSEMBLER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 9
      }
    ],
    technologies: []
  },
  [TroopCode.HAULER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      }
    ],
    technologies: []
  },
  [TroopCode.HARVESTER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.RECLAIMER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.LEGIONNAIRE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 4
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 1
      }
    ]
  },
  [TroopCode.INTERCEPTOR]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 6
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 3
      }
    ]
  },
  [TroopCode.ASSAULT_BEHEMOTH]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 2
      }
    ]
  },
  [TroopCode.SHOCK_TROOPER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 7
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 4
      }
    ]
  },
  [TroopCode.WAR_MACHINE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 2
      }
    ]
  },
  [TroopCode.DISRUPTOR]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 7
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 4
      }
    ]
  },
  [TroopCode.PRIME_UNIT]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 4
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 1
      }
    ]
  },
  [TroopCode.STRIKER_DRONE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 6
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 3
      }
    ]
  },
  [TroopCode.ASH_EMISSARY]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.PYRE_PILGRIM]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 9
      }
    ],
    technologies: []
  },
  [TroopCode.BONE_CART]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      }
    ],
    technologies: []
  },
  [TroopCode.SPORE_ACOLYTE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.SCRAP_LECTOR]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.PENITENT_HORDE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 4
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 1
      }
    ]
  },
  [TroopCode.WRAITH_LANCER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 6
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 3
      }
    ]
  },
  [TroopCode.HEMORRHAGE_CULTIST]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 7
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 4
      }
    ]
  },
  [TroopCode.CINDER_TITAN]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 2
      }
    ]
  },
  [TroopCode.DRIFTING_SPORE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.SEED_BEARER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 9
      }
    ],
    technologies: []
  },
  [TroopCode.MYCELIAL_PORTER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.SYMBIONT_GROWER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      }
    ],
    technologies: []
  },
  [TroopCode.DECOMPOSER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      }
    ],
    technologies: []
  },
  [TroopCode.ROOT_WARDEN]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 4
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 1
      }
    ]
  },
  [TroopCode.SPORE_SWARM]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 6
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 3
      }
    ]
  },
  [TroopCode.FUNGAL_COLOSSUS]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 2
      }
    ]
  },
  [TroopCode.TOXIC_HOWLER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 7
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 4
      }
    ]
  },
  [TroopCode.SENTINEL]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.FIELD_ENGINEER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 9
      }
    ],
    technologies: []
  },
  [TroopCode.SUPPLY_TRUCK]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.QUARTERMASTER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      }
    ],
    technologies: []
  },
  [TroopCode.SCRAPPER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      }
    ],
    technologies: []
  },
  [TroopCode.GRENADIER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 4
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 1
      }
    ]
  },
  [TroopCode.DRAGOON]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 6
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 3
      }
    ]
  },
  [TroopCode.SIEGE_TANK]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 2
      }
    ]
  },
  [TroopCode.MOBILE_MORTAR]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 7
      }
    ],
    technologies: [
      {
        code: TechnologyCode.REPLICATION_CATALYST,
        level: 4
      }
    ]
  },
  // Guild exclusives (slice 056): guild membership is checked on top (`GUILD_TROOPS`).
  [TroopCode.BUILDERS_ENGINEER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      },
      {
        code: BuildingCode.BUILDERS_WORKSHOP,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.MERCHANTS_CARAVAN]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      },
      {
        code: BuildingCode.MERCHANTS_HOUSE,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.HAULERS_MEGAHAULER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 4
      },
      {
        code: BuildingCode.HAULERS_RELAY,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.ARMY_ELITE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 5
      },
      {
        code: BuildingCode.ARMY_BARRACKS,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.ARMY_BREACHER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 4
      },
      {
        code: BuildingCode.ARMY_BARRACKS,
        level: 3
      }
    ],
    technologies: []
  },
  [TroopCode.DIGGERS_DIGGER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      },
      {
        code: BuildingCode.DIGGERS_MAPPER,
        level: 1
      }
    ],
    technologies: []
  },
  [TroopCode.SHADOWS_SHADE]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 2
      },
      {
        code: BuildingCode.SHADOWS_DEN,
        level: 1
      }
    ],
    technologies: [
      {
        code: TechnologyCode.ESPIONAGE,
        level: 2
      }
    ]
  },
  [TroopCode.SHADOWS_SCAVENGER]: {
    buildings: [
      {
        code: BuildingCode.CLONING_FACTORY,
        level: 3
      },
      {
        code: BuildingCode.SHADOWS_DEN,
        level: 1
      }
    ],
    technologies: []
  },
}
