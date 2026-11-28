import type { RelicDefinition } from '#content/relics/schema'

/** « L'Œil de Varga » (slice 051 §5): neutral, Collapse years, dug up behind the Échos; starts dormant. */
export const VARGA_EYE: RelicDefinition = {
  code: 'varga_eye',
  name: 'L\'Œil de Varga',
  flavour: 'Le noyau scellé de VARGA-7 : une sphère de verre noir et d\'acier, grosse comme un poing, derrière un volet fermé comme une paupière. On l\'a enterré la nuit de l\'Effondrement. On ne l\'a pas détruit.',
  faction_flavour: null,
  acquisition: 'excavate',
  chain: 'varga_eye',
  starts_dormant: true,
  powers: [
    {
      id: 'eye.watch',
      kind: 'passive',
      name: 'Veille',
      description: 'Le noyau compte, classe, retient. Vos expéditions savent où chercher et rapportent davantage. Le boîtier boit l\'eau de la ville pour rester froid.',
      hidden: false,
      effects: [
        {
          kind: 'expedition_reward_multiplier',
          value: 1.25,
        },
      ],
      drawbacks: [
        {
          kind: 'production_multiplier',
          resource: 'water',
          value: 0.8,
          scope: 'city',
        },
      ],
    },
    {
      id: 'eye.gaze',
      kind: 'active',
      name: 'Regard',
      description: 'Le volet s\'entrouvre au-dessus d\'une case. Pendant un instant, vous voyez tout ce qu\'il voit, loin autour.',
      hidden: false,
      effects: [
        {
          kind: 'reveal_area',
          radius: 6,
        },
      ],
      active: {
        cost: { plasma: 1000 },
        cooldown_s: 24 * 3600,
        target: 'cell',
      },
    },
    {
      id: 'eye.gaze_back',
      kind: 'world',
      name: 'Ce qui regarde en retour',
      description: 'Après sept jours d\'éveil, le noyau rappelle ses relais. Des bâtiments blancs, scellés, réapparaissent loin autour de la ville.',
      hint: '« Ce qui veille ne dort que d\'un œil. »',
      hidden: true,
      effects: [
        {
          kind: 'trigger_world_event',
          code: 'story_gaze',
        },
        {
          kind: 'spawn_sites',
          type: 'laboratory',
          count: 2,
          radius: 12,
        },
      ],
      world: {
        trigger: { held_for_s: 7 * 24 * 3600 },
        announce: 'Pendant une nuit entière, les écrans morts des ruines se sont rallumés.',
      },
    },
  ],
}
