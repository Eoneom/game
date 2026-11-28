import { TroopCode } from '@eoneom/api-client'

/**
 * La Symbiose (slice 036) and l'Ordre du Bastion (slice 037) have no dedicated artwork yet: reuse a related
 * existing picture until `/troops/<code>.png` lands (follow-ups tracked in specs/036-faction-symbiosis/spec.md
 * and specs/037-faction-bastion-order/spec.md).
 */
const placeholder_image_code: Partial<Record<TroopCode, TroopCode>> = {
  [TroopCode.DRIFTING_SPORE]: TroopCode.EXPLORER,
  [TroopCode.SEED_BEARER]: TroopCode.SETTLER,
  [TroopCode.MYCELIAL_PORTER]: TroopCode.LIGHT_TRANSPORTER,
  [TroopCode.SYMBIONT_GROWER]: TroopCode.SPORE_ACOLYTE,
  [TroopCode.DECOMPOSER]: TroopCode.RECYCLER,
  [TroopCode.ROOT_WARDEN]: TroopCode.LEGIONNAIRE,
  [TroopCode.SPORE_SWARM]: TroopCode.INTERCEPTOR,
  [TroopCode.FUNGAL_COLOSSUS]: TroopCode.ASSAULT_BEHEMOTH,
  [TroopCode.TOXIC_HOWLER]: TroopCode.SHOCK_TROOPER,
  [TroopCode.SENTINEL]: TroopCode.EXPLORER,
  [TroopCode.FIELD_ENGINEER]: TroopCode.SETTLER,
  [TroopCode.SUPPLY_TRUCK]: TroopCode.LIGHT_TRANSPORTER,
  [TroopCode.QUARTERMASTER]: TroopCode.FARMER,
  [TroopCode.SCRAPPER]: TroopCode.RECYCLER,
  [TroopCode.GRENADIER]: TroopCode.LEGIONNAIRE,
  [TroopCode.DRAGOON]: TroopCode.INTERCEPTOR,
  [TroopCode.SIEGE_TANK]: TroopCode.WAR_MACHINE,
  [TroopCode.MOBILE_MORTAR]: TroopCode.SHOCK_TROOPER,
  // Guild exclusives (slice 056): placeholders until the guild art lands (047 follow-up).
  [TroopCode.BUILDERS_ENGINEER]: TroopCode.SETTLER,
  [TroopCode.MERCHANTS_CARAVAN]: TroopCode.LIGHT_TRANSPORTER,
  [TroopCode.HAULERS_MEGAHAULER]: TroopCode.LIGHT_TRANSPORTER,
  [TroopCode.ARMY_ELITE]: TroopCode.LEGIONNAIRE,
  [TroopCode.ARMY_BREACHER]: TroopCode.ASSAULT_BEHEMOTH,
  [TroopCode.DIGGERS_DIGGER]: TroopCode.EXPLORER,
  [TroopCode.SHADOWS_SHADE]: TroopCode.SEEKER,
  [TroopCode.SHADOWS_SCAVENGER]: TroopCode.RECYCLER,
}

export const troopImageSrc = (code: TroopCode): string => {
  return `/troops/${placeholder_image_code[code] ?? code}.png`
}
