import { FactionCode } from '#core/faction/constant/code'
import type { RelicDefinition } from '#content/relics/schema'

/** « La Boussole-Mère » (slice 051 §5): Confédération, Collapse years, rebuilt at the Reliquaire. */
export const MOTHER_COMPASS: RelicDefinition = {
  code: 'mother_compass',
  name: 'La Boussole-Mère',
  flavour: 'Une boussole de polymère vivant, poussée autour de la puce de guidage d\'un ancien système logistique d\'Ostrel. Son aiguille ne montre jamais le nord. Técla Orée s\'en servait pour mener les convois d\'évacuation à travers les orages de plasma.',
  faction_flavour: FactionCode.THE_CONFEDERATION,
  acquisition: 'rebuild',
  chain: 'mother_compass',
  starts_dormant: false,
  rebuild: {
    cost: {
      plastic: 70000,
      mushroom: 50000,
      plasma: 15000,
      water: 2500,
    },
    duration_s: 16 * 3600,
  },
  powers: [
    {
      id: 'compass.steady',
      kind: 'passive',
      name: 'Cap tenu',
      description: 'L\'aiguille trouve toujours la route la plus sûre : vos convois avancent plus vite et chargent davantage.',
      hidden: false,
      effects: [
        {
          kind: 'movement_speed_multiplier',
          value: 1.1,
          applies: 'non_combat',
          from: 'player',
        },
        {
          kind: 'carrier_capacity_multiplier',
          value: 1.1,
        },
      ],
      drawbacks: [
        {
          kind: 'production_multiplier',
          resource: 'plasma',
          value: 0.9,
          scope: 'city',
        },
      ],
    },
    {
      id: 'compass.corridor',
      kind: 'active',
      name: 'Couloir de vent',
      description: 'Pendant deux heures, la boussole ouvre un passage dans les vents : tout ce qui quitte la ville va plus vite.',
      hidden: false,
      effects: [
        {
          kind: 'movement_speed_multiplier',
          value: 1.3,
          applies: 'all',
          from: 'city',
        },
      ],
      active: {
        cost: { plasma: 1500 },
        duration_s: 2 * 3600,
        cooldown_s: 24 * 3600,
        target: 'none',
      },
    },
    {
      id: 'compass.survey',
      kind: 'active',
      name: 'Relevé',
      description: 'L\'aiguille tremble au-dessus d\'une case et révèle tout ce qui l\'entoure, comme si le terrain se dessinait sous vos yeux.',
      hint: 'Orée écrit que l\'aiguille « sent le métal mort » à travers la terre.',
      hidden: true,
      effects: [
        {
          kind: 'reveal_area',
          radius: 4,
        },
      ],
      active: {
        cost: { water: 500 },
        cooldown_s: 12 * 3600,
        target: 'cell',
      },
    },
  ],
}
