export enum BuildingCode {
  RECYCLING_PLANT = 'recycling_plant',
  PLASTIC_WAREHOUSE = 'plastic_warehouse',
  MUSHROOM_FARM = 'mushroom_farm',
  MUSHROOM_WAREHOUSE = 'mushroom_warehouse',
  RESEARCH_LAB = 'research_lab',
  CLONING_FACTORY = 'cloning_factory',
  SOLAR_PANEL = 'solar_panel',
  CENTRAL_INDUCTOR = 'central_inductor',
  COMMAND_CENTER = 'command_center',
  UNDERGROUND_SHELTER = 'underground_shelter',
  CITY_WALL = 'city_wall',
  /** « Réfectoire » (slice 077): lowers the Upkeep of troops stationed in its city. */
  REFECTORY = 'refectory',
  /** « Agrandissement » (slice 074): +50 to the city's building level cap per level, outside the cap itself. */
  CITY_EXTENSION = 'city_extension',
  WATER_PURIFIER = 'water_purifier',
  TRADING_POST = 'trading_post',
  /** Relic rebuild, study and theft protection (slice 050). */
  RELIQUARY = 'reliquary',
  /** Terraforming projects of the city's cell (slice 060). */
  TERRAFORMING_STATION = 'terraforming_station',
  /** Guild exclusives (slice 056): neutral codes, named per faction in `content/guilds`. */
  BUILDERS_WORKSHOP = 'builders.workshop',
  SCHOLARS_LIBRARY = 'scholars.library',
  MERCHANTS_HOUSE = 'merchants.house',
  HAULERS_RELAY = 'haulers.relay',
  ARMY_BARRACKS = 'army.barracks',
  WARDENS_REPAIR = 'wardens.repair',
  DIGGERS_MAPPER = 'diggers.mapper',
  SHADOWS_DEN = 'shadows.den',
  /** « Coupole antiradiations » (slice 076): −4 points of storm production penalty per level, max level 5. */
  RADIATION_DOME = 'radiation_dome',
}
