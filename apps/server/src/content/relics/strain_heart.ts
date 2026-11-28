import { FactionCode } from '#core/faction/constant/code'
import type { RelicDefinition } from '#content/relics/schema'

/** « Le Cœur de Souche » (slice 051 §5): Symbiose, our era, dug up at the Racines-Mères (unguarded). */
export const STRAIN_HEART: RelicDefinition = {
  code: 'strain_heart',
  name: 'Le Cœur de Souche',
  flavour: 'Une capsule de verre du Programme Humus, à l\'étiquette presque effacée. À l\'intérieur, la culture mère de la souche S-9 bat encore, lentement, comme un cœur qui aurait tout son temps.',
  faction_flavour: FactionCode.THE_SYMBIOSIS,
  acquisition: 'excavate',
  chain: 'strain_heart',
  starts_dormant: false,
  powers: [
    {
      id: 'heart.pulse',
      kind: 'passive',
      name: 'Pulsation',
      description: 'Les filaments gagnent les fermes de la ville et les rendent plus généreuses. Ils digèrent aussi le plastique qu\'ils croisent.',
      hidden: false,
      effects: [
        {
          kind: 'production_multiplier',
          resource: 'mushroom',
          value: 1.2,
          scope: 'city',
        },
      ],
      drawbacks: [
        {
          kind: 'production_multiplier',
          resource: 'plastic',
          value: 0.9,
          scope: 'city',
        },
      ],
    },
    {
      id: 'heart.bloom',
      kind: 'active',
      name: 'Floraison',
      description: 'Arrosée d\'eau pure, la culture mère fleurit d\'un coup : trois heures de récolte de champignons en une nuit.',
      hidden: false,
      effects: [
        {
          kind: 'grant_resources',
          resource: 'mushroom',
          production_hours: 3,
        },
      ],
      active: {
        cost: { water: 300 },
        cooldown_s: 24 * 3600,
        target: 'none',
      },
    },
    {
      id: 'heart.swarm',
      kind: 'world',
      name: 'Essaimage',
      description: 'Laissée en paix assez longtemps, la souche essaime : des bosquets nouveaux percent les ruines autour de la ville.',
      hint: 'Jonas Brune : « La souche veut s\'étendre. Elle attend qu\'on la laisse en paix. »',
      hidden: true,
      effects: [
        {
          kind: 'spawn_sites',
          type: 'grove',
          count: 3,
          radius: 10,
        },
      ],
      world: {
        trigger: { held_for_s: 72 * 3600 },
        announce: 'Des bosquets inconnus percent les ruines.',
      },
    },
  ],
}
