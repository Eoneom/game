import { FactionCode } from '#core/faction/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import type { RelicDefinition } from '#content/relics/schema'

/** « L'Encensoir de la Première Cendre » (slice 051 §5): Liturgie des cendres, Collapse years, dug up behind guardians. */
export const FIRST_ASH_CENSER: RelicDefinition = {
  code: 'first_ash_censer',
  name: 'L\'Encensoir de la Première Cendre',
  flavour: 'Un encensoir taillé dans le boîtier d\'une cellule à plasma, noirci, encore tiède. Il garde la cendre de la première nuit du Grand Feu. Il ne refroidit jamais.',
  faction_flavour: FactionCode.THE_ASH_LITURGY,
  acquisition: 'excavate',
  chain: 'first_ash_censer',
  starts_dormant: false,
  powers: [
    {
      id: 'censer.fervour',
      kind: 'passive',
      name: 'Ferveur',
      description: 'L\'odeur de la cendre accompagne les troupes qui partent de la ville et les rend plus dures. Elle attire aussi les fidèles.',
      hidden: false,
      effects: [
        {
          kind: 'combat_attack_multiplier',
          value: 1.1,
          when: 'attacking_from_city',
        },
      ],
      drawbacks: [
        {
          kind: 'system_aggression',
          faction: FactionCode.THE_ASH_LITURGY,
          score: 600,
        },
        {
          kind: 'production_multiplier',
          resource: 'mushroom',
          value: 0.95,
          scope: 'city',
        },
      ],
    },
    {
      id: 'censer.starless',
      kind: 'active',
      name: 'Nuit sans étoiles',
      description: 'Pendant deux heures, une fumée grise couvre les départs de la ville : vos attaques n\'apparaissent pas chez ceux qu\'elles visent. La fumée prend son tribut.',
      hidden: false,
      effects: [ { kind: 'conceal_outgoing_attacks' } ],
      drawbacks: [
        {
          kind: 'troop_toll',
          ratio: 0.05,
          roles: [ TroopRole.COMBAT ],
        },
      ],
      active: {
        cost: { plasma: 2000 },
        duration_s: 2 * 3600,
        cooldown_s: 48 * 3600,
        target: 'none',
      },
    },
    {
      id: 'censer.call',
      kind: 'world',
      name: 'Appel des fidèles',
      description: 'Après quatre jours, l\'encens a voyagé : deux autels des cendres se dressent dans les ruines autour de la ville.',
      hint: 'Mère Ocre : « Là où brûle l\'encens, les fidèles viennent. »',
      hidden: true,
      effects: [
        {
          kind: 'spawn_sites',
          type: 'ash_altar',
          count: 2,
          radius: 8,
        },
      ],
      world: {
        trigger: { held_for_s: 96 * 3600 },
        announce: 'Des cloches de cendre sonnent quelque part.',
      },
    },
  ],
}
