import { BuildingCode } from '#core/building/constant/code'

export const building_order: Record<BuildingCode, number> = {
  // Slice 074: the Agrandissement comes before the other buildings.
  [BuildingCode.CITY_EXTENSION]: 0,
  [BuildingCode.RECYCLING_PLANT]: 1,
  [BuildingCode.PLASTIC_WAREHOUSE]: 2,
  [BuildingCode.MUSHROOM_FARM]: 3,
  [BuildingCode.MUSHROOM_WAREHOUSE]: 4,
  [BuildingCode.RESEARCH_LAB]: 5,
  [BuildingCode.CLONING_FACTORY]: 6,
  [BuildingCode.SOLAR_PANEL]: 7,
  [BuildingCode.CENTRAL_INDUCTOR]: 8,
  [BuildingCode.COMMAND_CENTER]: 9,
  [BuildingCode.UNDERGROUND_SHELTER]: 10,
  [BuildingCode.CITY_WALL]: 11,
  // Slice 077: right after the military buildings.
  [BuildingCode.REFECTORY]: 11.5,
  [BuildingCode.WATER_PURIFIER]: 12,
  [BuildingCode.TRADING_POST]: 13,
  [BuildingCode.RELIQUARY]: 14,
  // Guild exclusives (slice 056).
  [BuildingCode.BUILDERS_WORKSHOP]: 15,
  [BuildingCode.SCHOLARS_LIBRARY]: 16,
  [BuildingCode.MERCHANTS_HOUSE]: 17,
  [BuildingCode.HAULERS_RELAY]: 18,
  [BuildingCode.ARMY_BARRACKS]: 19,
  [BuildingCode.WARDENS_REPAIR]: 20,
  [BuildingCode.DIGGERS_MAPPER]: 21,
  [BuildingCode.SHADOWS_DEN]: 22,
  // Slice 060.
  [BuildingCode.TERRAFORMING_STATION]: 23,
  // Slice 076.
  [BuildingCode.RADIATION_DOME]: 24,
}
