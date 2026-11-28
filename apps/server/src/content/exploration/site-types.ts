import { CellType } from '#core/world/value/cell-type'
import type { SiteTypeDefinition } from '#content/exploration/schema'

/** The eight public site types (slice 051 §2, rules of slice 049). */
export const SITE_TYPES: SiteTypeDefinition[] = [
  {
    code: 'bunker',
    name: 'Bunker effondré',
    description: 'Un abri de béton à demi enterré, du temps des grandes chaleurs. Une porte tient encore.',
    terrain: {
      kind: 'types',
      types: [ CellType.RUINS ],
    },
    visits: 4,
    tier_weights: [
      60,
      30,
      10,
    ],
    spawn_weight: 18,
  },
  {
    code: 'convoy',
    name: 'Convoi échoué',
    description: 'Des camions immobilisés sur une ancienne route, des conteneurs marqués Ostrel.',
    terrain: {
      kind: 'types',
      types: [
        CellType.FOREST,
        CellType.RUINS,
      ],
    },
    visits: 3,
    tier_weights: [
      70,
      25,
      5,
    ],
    spawn_weight: 18,
  },
  {
    code: 'tower',
    name: 'Tour affaissée',
    description: 'Une tour qui penche, ses antennes toujours dressées au sommet.',
    terrain: {
      kind: 'types',
      types: [ CellType.RUINS ],
    },
    visits: 4,
    tier_weights: [
      60,
      30,
      10,
    ],
    spawn_weight: 14,
  },
  {
    code: 'laboratory',
    name: 'Laboratoire scellé',
    description: 'Une aile blanche de laboratoire ou de centre de données, portes scellées, bandes d\'avertissement.',
    terrain: {
      kind: 'types',
      types: [ CellType.RUINS ],
    },
    visits: 3,
    tier_weights: [
      30,
      50,
      20,
    ],
    spawn_weight: 8,
  },
  {
    code: 'grove',
    name: 'Bosquet muté',
    description: 'Des arbres soudés aux champignons, des spores en suspension dans l\'air.',
    terrain: {
      kind: 'types',
      types: [ CellType.FOREST ],
    },
    visits: 4,
    tier_weights: [
      60,
      30,
      10,
    ],
    spawn_weight: 14,
  },
  {
    code: 'depot',
    name: 'Dépôt militaire',
    description: 'Une réserve de l\'armée derrière les barbelés : sacs de sable, hangars, mines.',
    terrain: {
      kind: 'types',
      types: [
        CellType.FOREST,
        CellType.RUINS,
      ],
    },
    visits: 4,
    tier_weights: [
      50,
      35,
      15,
    ],
    spawn_weight: 12,
  },
  {
    code: 'ash_altar',
    name: 'Autel des cendres',
    description: 'Des cloches, des bols de cendre, des chants au crépuscule.',
    terrain: { kind: 'any' },
    visits: 3,
    tier_weights: [
      0,
      60,
      40,
    ],
    spawn_weight: 6,
  },
  {
    code: 'spring',
    name: 'Source souterraine',
    description: 'Une eau claire remonte des profondeurs ; au fond, une lueur douce là où fuit une vieille cellule à plasma.',
    terrain: { kind: 'lake_or_shore' },
    visits: 5,
    tier_weights: [
      70,
      25,
      5,
    ],
    spawn_weight: 10,
  },
]
