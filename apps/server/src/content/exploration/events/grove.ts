import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import {
  chainStart,
  delay,
  guardian,
  leave,
  lore,
  loss,
  outcome,
  range,
  recruits,
  resources,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Bosquet muté » (slice 051 §3). */
export const GROVE_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.grove.01',
    site_type: 'grove',
    title: 'Les spores dorées',
    text: 'Une clairière baignée d\'une poussière dorée qui flotte sans tomber. Elle se dépose sur les épaules et sur les armes, sent le pain chaud et la terre mouillée. Sous les arbres, les champignons sont gros comme des roues de charrette.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Masques en place, récolter',
        hint: 'Plus lent, mais personne ne respire la poussière',
        outcomes: [ outcome('masked', 1, 'Masques serrés, vos troupes coupent les chapeaux au ras du pied.', resources({ mushroom: range(500, 800) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Récolter à mains nues',
        hint: 'Deux fois plus vite, et la poussière n\'a rien de méchant. A priori',
        outcomes: [
          outcome('fast', 70, 'La récolte est énorme. La poussière dorée colle aux mains pendant des jours, sans autre effet.', resources({ mushroom: range(900, 1400) })),
          outcome('cough', 30, 'Au soir, plusieurs hommes toussent une poussière dorée. Certains ne se réveillent pas.', loss(0.1)),
        ],
      },
      leave('Contourner la clairière'),
    ],
  },
  {
    id: 'evt.grove.02',
    site_type: 'grove',
    title: 'L\'arbre qui bourdonne',
    text: 'Un tronc énorme bourdonne quand on pose la main dessus, un bourdonnement grave qui remonte dans les dents. En grattant la terre, vos éclaireurs trouvent la raison : ses racines enserrent une vieille ligne électrique enterrée, qui transporte encore du courant.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Écouter',
        hint: 'Suivre la ligne plutôt que l\'arbre',
        outcomes: [
          outcome('line', 40, 'La ligne mène à un boîtier de jonction. Dedans, quelqu\'un a glissé un document plié, à l\'abri de l\'eau.', chainStart('any')),
          outcome('plate', 60, 'Sur une borne au pied de l\'arbre, une plaque gravée a survécu aux racines.', lore('before')),
        ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Abattre l\'arbre',
        hint: 'Son bois et ses champignons valent une récolte entière',
        outcomes: [
          outcome('fell', 70, 'L\'arbre tombe dans un craquement d\'étincelles. Ses champignons nourriront la colonie longtemps.', resources({ mushroom: range(800, 1200) })),
          outcome('lost', 30, 'En tombant, l\'arbre ouvre la forêt sur un dédale de racines. Plusieurs éclaireurs s\'y perdent et ne reviennent pas.', loss(0.1)),
        ],
      },
      leave('Laisser l\'arbre chanter'),
    ],
  },
  {
    id: 'evt.grove.03',
    site_type: 'grove',
    title: 'Les égarés',
    text: 'Autour d\'un feu, des ermites à moitié couverts de mycélium partagent une soupe. Des filaments blancs leur courent sur les bras et dans les cheveux. Ils ne semblent pas en souffrir. Ils invitent vos troupes à s\'asseoir, sans poser de questions.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Partager leur repas',
        hint: 'Ils ont l\'air de connaître la forêt mieux que personne',
        outcomes: [ outcome('meal', 1, 'La soupe est bonne. Au matin, quelques ermites décident de suivre vos troupes pour cultiver ailleurs.', recruits(TroopRole.CULTIVATOR, 2, 4)) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Exiger le passage',
        hint: 'Leurs réserves sont pleines, leurs gardiens moins aimables',
        outcomes: [
          outcome('demand', 1, 'Les ermites se lèvent. Des gardiens couverts d\'écorce sortent d\'entre les arbres.', skirmish({
            guardians: [ guardian(TroopCode.ROOT_WARDEN, 25) ],
            on_win: [ resources({ mushroom: range(900, 1300) }) ],
          })),
        ],
      },
      leave('Les saluer et repartir'),
    ],
  },
  {
    id: 'evt.grove.04',
    site_type: 'grove',
    title: 'Le cercle de champignons',
    text: 'Un cercle parfait de champignons blancs, large comme une place de village. À l\'intérieur, l\'herbe est rase et sèche, et aucun oiseau ne chante. Au centre, la terre est légèrement bombée, comme si quelque chose dormait dessous.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Contourner le cercle',
        hint: 'Récolter les bords sans mettre un pied dedans',
        outcomes: [ outcome('edge', 1, 'Vos troupes cueillent les champignons du bord sans franchir le cercle.', resources({ mushroom: range(300, 500) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Entrer dans le cercle',
        hint: 'Ce qui dort au centre a peut-être été enterré là exprès',
        outcomes: [
          outcome('buried', 40, 'Au centre, sous une mince couche de terre, une boîte métallique étanche protège des papiers.', lore('last_years')),
          outcome('sleep', 40, 'Vos troupes s\'endorment au centre du cercle et se réveillent une heure plus tard, couvertes de champignons comestibles.', delay(60), resources({ mushroom: range(1000) })),
          outcome('rot', 20, 'Le sol cède au centre du cercle sur une fosse de pourriture. Tout le monde n\'en ressort pas.', loss(0.15)),
        ],
      },
      leave('Ne pas déranger le cercle'),
    ],
  },
]
