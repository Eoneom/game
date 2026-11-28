import type { RelicDefinition } from '#content/relics/schema'

/** « Le Prisme Ostrel » (slice 051 §5): neutral, our era, rebuilt at the Reliquaire; its hidden world power wakes the Œil. */
export const OSTREL_PRISM: RelicDefinition = {
  code: 'ostrel_prism',
  name: 'Le Prisme Ostrel',
  flavour: 'Une lentille de cristal qui a poussé pendant des mois dans un four à plasma d\'Ostrel. Trois seulement en sont sorties limpides. Elle concentre le plasma et, à pleine puissance, elle bourdonne.',
  faction_flavour: null,
  acquisition: 'rebuild',
  chain: 'ostrel_prism',
  starts_dormant: false,
  rebuild: {
    cost: {
      plastic: 60000,
      mushroom: 60000,
      plasma: 35000,
      water: 3000,
    },
    duration_s: 20 * 3600,
  },
  powers: [
    {
      id: 'prism.focus',
      kind: 'passive',
      name: 'Focale',
      description: 'Placé devant l\'inducteur central, le cristal concentre le plasma de la ville. Il lui faut, pour cela, un peu plus de courant.',
      hidden: false,
      effects: [
        {
          kind: 'production_multiplier',
          resource: 'plasma',
          value: 1.25,
          scope: 'city',
        },
      ],
      drawbacks: [
        {
          kind: 'energy_consumption_multiplier',
          value: 1.1,
        },
      ],
    },
    {
      id: 'prism.overload',
      kind: 'active',
      name: 'Surcharge',
      description: 'Refroidi à l\'eau pure, le cristal supporte une pleine charge : quatre heures de plasma tombent d\'un coup dans les réserves.',
      hidden: false,
      effects: [
        {
          kind: 'grant_resources',
          resource: 'plasma',
          production_hours: 4,
        },
      ],
      active: {
        cost: { water: 300 },
        cooldown_s: 24 * 3600,
        target: 'none',
      },
    },
    {
      id: 'prism.resonance',
      kind: 'world',
      name: 'Résonance',
      description: 'Poussé au-delà de sa charge, le cristal chante sur une seule note. Partout dans le monde, ce qui dormait l\'entend.',
      hint: 'Varga : « Si le prisme chante, l\'Œil l\'entendra. »',
      hidden: true,
      effects: [
        {
          kind: 'awaken_relic',
          relic: 'varga_eye',
        },
        {
          kind: 'trigger_world_event',
          code: 'story_resonance',
        },
      ],
      world: {
        trigger: 'on_activate',
        cooldown_s: 7 * 24 * 3600,
        announce: 'Toutes les vieilles radios grésillent en même temps, sur la même note, d\'un bout à l\'autre du monde.',
      },
    },
  ],
}
