import { FactionCode } from '#core/faction/constant/code'
import type { RelicDefinition } from '#content/relics/schema'

/** « La Clé du Protocole Rempart » (slice 051 §5): Bastion, Collapse years, rebuilt at the Reliquaire. */
export const RAMPART_KEY: RelicDefinition = {
  code: 'rampart_key',
  name: 'La Clé du Protocole Rempart',
  flavour: 'Un module de commande vert olive, lourd comme une brique, autour d\'un treillis de verre où dorment tous les codes d\'accès des anciens campus. Sous le Protocole Rempart, elle pouvait verrouiller n\'importe quel site vital. L\'Ordre a juré de ne jamais la reconstituer.',
  faction_flavour: FactionCode.THE_BASTION_ORDER,
  acquisition: 'rebuild',
  chain: 'rampart_key',
  starts_dormant: false,
  rebuild: {
    cost: {
      plastic: 50000,
      mushroom: 70000,
      plasma: 20000,
      water: 2500,
    },
    duration_s: 16 * 3600,
  },
  powers: [
    {
      id: 'key.perimeter',
      kind: 'passive',
      name: 'Périmètre',
      description: 'La clé tient les défenses de la ville comme autrefois les grilles des campus. Les troupes, elles, quittent la ville à contrecœur.',
      hidden: false,
      effects: [
        {
          kind: 'defense_life_multiplier',
          value: 1.15,
        },
      ],
      drawbacks: [
        {
          kind: 'movement_speed_multiplier',
          value: 0.9,
          applies: 'combat',
          from: 'city',
        },
      ],
    },
    {
      id: 'key.lockdown',
      kind: 'active',
      name: 'Verrouillage',
      description: 'Pendant six heures, la ville se ferme comme un site vital : ses défenseurs tiennent bien plus longtemps.',
      hidden: false,
      effects: [
        {
          kind: 'combat_life_multiplier',
          value: 1.2,
          when: 'defending_city',
        },
      ],
      active: {
        cost: { plasma: 3000 },
        duration_s: 6 * 3600,
        cooldown_s: 48 * 3600,
        target: 'none',
      },
    },
    {
      id: 'key.sentinel',
      kind: 'passive',
      name: 'Sentinelle',
      description: 'La clé reconnaît ceux qui approchent : vous voyez venir les attaques plus tôt, et elle se laisse moins facilement emporter.',
      hint: 'Marchetti : « Le Rempart voit venir. Il l\'a toujours fait. »',
      hidden: true,
      effects: [
        {
          kind: 'detection_bonus',
          levels: 1,
        },
        {
          kind: 'theft_chance_delta',
          value: -0.15,
        },
      ],
    },
  ],
}
