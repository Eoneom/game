import type {
  RelicEffect,
  RelicResource,
} from '#content/relics/schema'
import { FactionCode } from '#core/faction/constant/code'
import type { RelicCode } from '#core/journal/constant/arc'
import type { SiteTypeCode } from '#core/site/constant/type'
import { TroopRole } from '#core/troop/constant/role'

/** French texts of relic effects sent by the API (`effects_text`, `drawbacks_text`, slice 050). */

const NBSP = ' '

const RESOURCE_NAME: Record<RelicResource, string> = {
  plastic: 'plastique',
  mushroom: 'champignons',
  plasma: 'plasma',
  water: 'eau',
}

const FACTION_NAME: Record<FactionCode, string> = {
  [FactionCode.THE_CONFEDERATION]: 'la Confédération',
  [FactionCode.THE_TECHNOLOGICAL_SINGULARITY]: 'la Singularité',
  [FactionCode.THE_ASH_LITURGY]: 'la Liturgie des cendres',
  [FactionCode.THE_SYMBIOSIS]: 'la Symbiose',
  [FactionCode.THE_BASTION_ORDER]: 'l\'Ordre du Bastion',
}

const ROLE_NAME: Record<TroopRole, string> = {
  [TroopRole.SCOUT]: 'éclaireurs',
  [TroopRole.FOUNDER]: 'fondateurs',
  [TroopRole.CARRIER]: 'transporteurs',
  [TroopRole.CULTIVATOR]: 'cultivateurs',
  [TroopRole.SALVAGER]: 'récupérateurs',
  [TroopRole.COMBAT]: 'troupes de combat',
  [TroopRole.ENGINEER]: 'ingénieurs',
}

export interface RelicTextNames {
  siteType: (code: SiteTypeCode) => string
  relic: (code: RelicCode) => string
}

/** `1.25` → « +25 % », `0.9` → « −10 % » (narrow signs, non-breaking space). */
const percent = (multiplier: number): string => {
  const delta = Math.round((multiplier - 1) * 100)
  return `${delta >= 0 ? '+' : '−'}${Math.abs(delta)}${NBSP}%`
}

const points = (delta: number): string => {
  const value = Math.round(delta * 100)
  return `${value >= 0 ? '+' : '−'}${Math.abs(value)}${NBSP}points`
}

const hours = (value: number): string => `${value}${NBSP}h`

export const relicEffectText = (effect: RelicEffect, names: RelicTextNames): string => {
  switch (effect.kind) {
  case 'production_multiplier':
    return `${percent(effect.value)} ${RESOURCE_NAME[effect.resource]} ${effect.scope === 'city' ? 'dans la ville' : 'dans toutes vos villes'}`
  case 'energy_consumption_multiplier':
    return `${percent(effect.value)} consommation d'énergie de la ville`
  case 'combat_attack_multiplier':
  case 'combat_life_multiplier': {
    const stat = effect.kind === 'combat_attack_multiplier' ? 'attaque' : 'vie'
    const when = effect.when === 'attacking_from_city'
      ? 'des troupes de combat parties de la ville'
      : effect.when === 'defending_city'
        ? 'des troupes de combat qui défendent la ville'
        : 'de vos troupes de combat'
    return `${percent(effect.value)} ${stat} ${when}`
  }
  case 'defense_life_multiplier':
    return `${percent(effect.value)} vie des défenses de la ville`
  case 'movement_speed_multiplier': {
    const what = effect.applies === 'combat' ? 'des attaques' : effect.applies === 'non_combat' ? 'des mouvements sans combat' : 'des mouvements'
    const from = effect.from === 'city' ? (effect.applies === 'combat' ? ' parties de la ville' : ' partis de la ville') : ''
    return `${percent(effect.value)} vitesse ${what}${from}`
  }
  case 'carrier_capacity_multiplier':
    return `${percent(effect.value)} capacité de transport`
  case 'detection_bonus':
    return `+${effect.levels}${NBSP}niveau${effect.levels > 1 ? 'x' : ''} de détection contre les attaques visant la ville`
  case 'conceal_outgoing_attacks':
    return 'Les attaques parties de la ville n\'apparaissent pas chez leurs cibles'
  case 'loot_shelter_multiplier':
    return `${percent(effect.value)} ressources abritées du pillage dans la ville`
  case 'theft_chance_delta':
    return `${points(effect.value)} de risque de vol des reliques de la ville`
  case 'expedition_reward_multiplier':
    return `${percent(effect.value)} ressources trouvées en expédition`
  case 'system_aggression':
    return `Vos villes attirent ${FACTION_NAME[effect.faction]}`
  case 'grant_resources':
    return `${hours(effect.production_hours)} de production de ${RESOURCE_NAME[effect.resource]} versées dans la ville`
  case 'troop_toll': {
    const who = effect.roles?.length ? effect.roles.map(role => ROLE_NAME[role]).join(', ') : 'troupes'
    return `Perte de ${Math.round(effect.ratio * 100)}${NBSP}% des ${who} de la ville`
  }
  case 'reveal_area':
    return `Révèle un rayon de ${effect.radius}${NBSP}cases autour de la case visée`
  case 'spawn_sites':
    return `Fait apparaître ${effect.count} site${effect.count > 1 ? 's' : ''} «${NBSP}${names.siteType(effect.type)}${NBSP}» à ${effect.radius}${NBSP}cases ou moins de la ville`
  case 'awaken_relic':
    return `Éveille les exemplaires en sommeil de «${NBSP}${names.relic(effect.relic)}${NBSP}»`
  case 'trigger_world_event':
    return 'Quelque chose se produit dans le monde entier'
  }
}
