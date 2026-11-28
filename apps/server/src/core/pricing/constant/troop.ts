import { CountCosts } from '#core/pricing/value/count'
import { TroopCode } from '#core/troop/constant/code'

export const CLONING_FACTORY_REDUCTION_PER_LEVEL = 10
export const REPLICATION_CATALYST_REDUCTION_PER_LEVEL = 10

export const troop_costs: Record<TroopCode, CountCosts> = {
  [TroopCode.EXPLORER]: {
    plastic: 5,
    mushroom: 8,
    duration: 30
  },
  [TroopCode.SETTLER]: {
    plastic: 10000,
    mushroom: 20000,
    duration: 1800
  },
  [TroopCode.LIGHT_TRANSPORTER]: {
    plastic: 1500,
    mushroom: 1000,
    duration: 120
  },
  [TroopCode.FARMER]: {
    plastic: 500,
    mushroom: 1000,
    duration: 50
  },
  [TroopCode.RECYCLER]: {
    plastic: 1000,
    mushroom: 500,
    duration: 50
  },
  [TroopCode.SEEKER]: {
    plastic: 5,
    mushroom: 8,
    duration: 30
  },
  [TroopCode.ASSEMBLER]: {
    plastic: 10000,
    mushroom: 20000,
    duration: 1800
  },
  [TroopCode.HAULER]: {
    plastic: 1500,
    mushroom: 1000,
    duration: 120
  },
  [TroopCode.HARVESTER]: {
    plastic: 500,
    mushroom: 1000,
    duration: 50
  },
  [TroopCode.RECLAIMER]: {
    plastic: 1000,
    mushroom: 500,
    duration: 50
  },
  [TroopCode.LEGIONNAIRE]: {
    plastic: 1250,
    mushroom: 1250,
    duration: 100
  },
  [TroopCode.INTERCEPTOR]: {
    plastic: 1750,
    mushroom: 1000,
    duration: 140
  },
  [TroopCode.ASSAULT_BEHEMOTH]: {
    plastic: 1400,
    mushroom: 1100,
    duration: 110
  },
  [TroopCode.SHOCK_TROOPER]: {
    plastic: 1600,
    mushroom: 900,
    duration: 133
  },
  [TroopCode.WAR_MACHINE]: {
    plastic: 1350,
    mushroom: 1150,
    duration: 105
  },
  [TroopCode.DISRUPTOR]: {
    plastic: 1650,
    mushroom: 875,
    duration: 135
  },
  [TroopCode.PRIME_UNIT]: {
    plastic: 1200,
    mushroom: 1300,
    duration: 98
  },
  [TroopCode.STRIKER_DRONE]: {
    plastic: 1800,
    mushroom: 950,
    duration: 138
  },
  [TroopCode.ASH_EMISSARY]: {
    plastic: 5,
    mushroom: 8,
    duration: 30
  },
  [TroopCode.PYRE_PILGRIM]: {
    plastic: 10000,
    mushroom: 20000,
    duration: 1800
  },
  [TroopCode.BONE_CART]: {
    plastic: 1500,
    mushroom: 1000,
    duration: 120
  },
  [TroopCode.SPORE_ACOLYTE]: {
    plastic: 500,
    mushroom: 1000,
    duration: 50
  },
  [TroopCode.SCRAP_LECTOR]: {
    plastic: 1000,
    mushroom: 500,
    duration: 50
  },
  [TroopCode.PENITENT_HORDE]: {
    plastic: 1250,
    mushroom: 1250,
    duration: 100
  },
  [TroopCode.WRAITH_LANCER]: {
    plastic: 1750,
    mushroom: 1000,
    duration: 140
  },
  [TroopCode.HEMORRHAGE_CULTIST]: {
    plastic: 1600,
    mushroom: 900,
    duration: 133
  },
  [TroopCode.CINDER_TITAN]: {
    plastic: 1400,
    mushroom: 1100,
    duration: 110
  },
  [TroopCode.DRIFTING_SPORE]: {
    plastic: 5,
    mushroom: 8,
    duration: 30
  },
  [TroopCode.SEED_BEARER]: {
    plastic: 10000,
    mushroom: 20000,
    duration: 1800
  },
  [TroopCode.MYCELIAL_PORTER]: {
    plastic: 1500,
    mushroom: 1000,
    duration: 120
  },
  [TroopCode.SYMBIONT_GROWER]: {
    plastic: 500,
    mushroom: 1000,
    duration: 50
  },
  [TroopCode.DECOMPOSER]: {
    plastic: 1000,
    mushroom: 500,
    duration: 50
  },
  [TroopCode.ROOT_WARDEN]: {
    plastic: 940,
    mushroom: 940,
    duration: 75
  },
  [TroopCode.SPORE_SWARM]: {
    plastic: 1310,
    mushroom: 750,
    duration: 105
  },
  [TroopCode.FUNGAL_COLOSSUS]: {
    plastic: 1050,
    mushroom: 825,
    duration: 83
  },
  [TroopCode.TOXIC_HOWLER]: {
    plastic: 1200,
    mushroom: 675,
    duration: 100
  },
  [TroopCode.SENTINEL]: {
    plastic: 5,
    mushroom: 8,
    duration: 30
  },
  [TroopCode.FIELD_ENGINEER]: {
    plastic: 10000,
    mushroom: 20000,
    duration: 1800
  },
  [TroopCode.SUPPLY_TRUCK]: {
    plastic: 1500,
    mushroom: 1000,
    duration: 120
  },
  [TroopCode.QUARTERMASTER]: {
    plastic: 500,
    mushroom: 1000,
    duration: 50
  },
  [TroopCode.SCRAPPER]: {
    plastic: 1000,
    mushroom: 500,
    duration: 50
  },
  [TroopCode.GRENADIER]: {
    plastic: 1560,
    mushroom: 1560,
    duration: 125
  },
  [TroopCode.DRAGOON]: {
    plastic: 2190,
    mushroom: 1250,
    duration: 175
  },
  [TroopCode.SIEGE_TANK]: {
    plastic: 1750,
    mushroom: 1375,
    duration: 138
  },
  [TroopCode.MOBILE_MORTAR]: {
    plastic: 2000,
    mushroom: 1125,
    duration: 166
  },
  // Guild exclusives (slice 056); the elite costs 1.5 × the reference line infantry (legionnaire).
  [TroopCode.BUILDERS_ENGINEER]: {
    plastic: 800,
    mushroom: 1200,
    duration: 90
  },
  [TroopCode.MERCHANTS_CARAVAN]: {
    plastic: 6000,
    mushroom: 4000,
    plasma: 200,
    duration: 400
  },
  [TroopCode.HAULERS_MEGAHAULER]: {
    plastic: 8000,
    mushroom: 6000,
    plasma: 300,
    duration: 500
  },
  [TroopCode.ARMY_ELITE]: {
    plastic: 1875,
    mushroom: 1875,
    duration: 150
  },
  [TroopCode.ARMY_BREACHER]: {
    plastic: 2200,
    mushroom: 1600,
    plasma: 100,
    duration: 180
  },
  [TroopCode.DIGGERS_DIGGER]: {
    plastic: 900,
    mushroom: 900,
    duration: 80
  },
  [TroopCode.SHADOWS_SHADE]: {
    plastic: 60,
    mushroom: 90,
    plasma: 10,
    duration: 90
  },
  [TroopCode.SHADOWS_SCAVENGER]: {
    plastic: 2500,
    mushroom: 1500,
    duration: 150
  },
}
