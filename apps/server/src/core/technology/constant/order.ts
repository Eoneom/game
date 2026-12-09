import { TechnologyCode } from '#core/technology/constant/code'

export const technology_order: Record<TechnologyCode, number> = {
  [TechnologyCode.ARCHITECTURE]: 1,
  [TechnologyCode.REPLICATION_CATALYST]: 2,
  [TechnologyCode.OUTPOST_LOGISTICS]: 3,
  [TechnologyCode.OUTPOST_EXPANSION]: 4,
  [TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION]: 5,
  [TechnologyCode.BALLISTIC_ALLOYS]: 6,
  [TechnologyCode.ORGANIC_PLATING]: 7,
  [TechnologyCode.TACTICAL_PROPULSION]: 8,
  [TechnologyCode.ADVANCED_RECYCLING]: 9,
  [TechnologyCode.AGRONOMY]: 10,
  // Slice 077.
  [TechnologyCode.RATIONING]: 10.1,
  [TechnologyCode.FIELD_RATIONS]: 10.2,
  [TechnologyCode.STORAGE_COMPRESSION]: 11,
  [TechnologyCode.PLASMA_CONTAINMENT]: 12,
  [TechnologyCode.FORTIFICATION]: 13,
  [TechnologyCode.ESPIONAGE]: 14,
  [TechnologyCode.DETECTION]: 15,
  [TechnologyCode.BUILDERS_PREFAB]: 16,
  [TechnologyCode.SCHOLARS_REVERSE]: 17,
  [TechnologyCode.SCHOLARS_METHOD]: 18,
  [TechnologyCode.DIGGERS_STRATIGRAPHY]: 19,
  // Slice 076.
  [TechnologyCode.METEOROLOGY]: 20,
}
