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
  revealArea,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Tour affaissée » (slice 051 §3). */
export const TOWER_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.tower.01',
    site_type: 'tower',
    title: 'Le point de vue',
    text: 'L\'escalier de secours colle encore à la façade, tordu comme un ressort. Il manque des marches par endroits. Tout en haut, le vent fait tinter les antennes. D\'ici, on ne voit que des toits ; de là-haut, on verrait sans doute tout le pays.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Grimper au sommet',
        hint: 'La vue la plus large, si les marches tiennent',
        outcomes: [
          outcome('summit', 80, 'Du haut de la tour, vos éclaireurs voient loin et dessinent tout ce qu\'ils voient.', revealArea(3)),
          outcome('fall', 20, 'Une marche cède sous un éclaireur. Les autres atteignent le sommet et dessinent la région, le cœur serré.', revealArea(3), loss(0.05)),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Monter à mi-hauteur',
        hint: 'Moins loin, mais l\'escalier y est encore solide',
        outcomes: [ outcome('half', 1, 'À mi-hauteur, la vue s\'ouvre déjà sur les environs.', revealArea(2)) ],
      },
      leave('Rester au pied de la tour'),
    ],
  },
  {
    id: 'evt.tower.02',
    site_type: 'tower',
    title: 'L\'antenne qui grésille',
    text: 'Dans une pièce technique, une radio fonctionne encore sur batterie solaire. Elle répète en boucle une alerte de chaleur, toujours la même, d\'une voix beaucoup trop calme : « Restez à l\'intérieur. Hydratez-vous. Évitez tout effort entre midi et dix-huit heures. »',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Enregistrer le message',
        hint: 'Il y a peut-être autre chose sur la bande',
        outcomes: [
          outcome('tape', 70, 'Sous l\'alerte, la bande garde d\'autres enregistrements, plus anciens. Vos éclaireurs les recopient.', lore('before')),
          outcome('other', 30, 'Entre deux alertes, la bande garde un autre message, qui n\'a rien à voir avec la chaleur.', chainStart('any')),
        ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Remettre l\'émetteur en marche',
        hint: 'Quelqu\'un répondra. Reste à savoir qui',
        outcomes: [
          outcome('answer', 50, 'Une heure plus tard, une voix répond. Des survivants rejoignent la tour et décident de suivre vos troupes.', recruits(TroopRole.SCOUT, 3, 5)),
          outcome('cult', 50, 'Ce sont des cloches qui répondent, puis des chants. La Liturgie a entendu l\'appel.', skirmish({
            guardians: [ guardian(TroopCode.PENITENT_HORDE, 15) ],
            on_win: [
              resources({ plasma: range(200, 300) }),
              lore('before'),
            ],
          })),
        ],
      },
      leave('Couper la radio et partir'),
    ],
  },
  {
    id: 'evt.tower.03',
    site_type: 'tower',
    title: 'Les étages effondrés',
    text: 'Les étages se sont empilés les uns sur les autres comme des assiettes. Entre les dalles, on devine des bureaux : des chaises à roulettes, des écrans noirs, une plante en plastique toujours verte. Le rez-de-chaussée, lui, a tenu.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Descendre dans les décombres',
        hint: 'Les bureaux du bas n\'ont jamais été fouillés',
        outcomes: [
          outcome('offices', 65, 'Sous les dalles, des étages entiers de mobilier et de câbles attendaient.', resources({ plastic: range(700, 1100) })),
          outcome('shift', 35, 'Les décombres bougent. Vos troupes ressortent plus vite qu\'elles ne sont entrées, avec des blessés et quelques prises.', loss(0.15), resources({ plastic: range(300) })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Fouiller le rez-de-chaussée',
        hint: 'Peu de chose, mais le plafond tient',
        outcomes: [ outcome('lobby', 1, 'Le hall et les locaux techniques livrent un peu de matériel.', resources({ plastic: range(300, 500) })) ],
      },
      leave('Laisser la tour'),
    ],
  },
  {
    id: 'evt.tower.04',
    site_type: 'tower',
    title: 'Le nid',
    text: 'Les derniers étages sont blancs de fientes. Des oiseaux énormes, au plumage pelé, tournent autour de la tour en criant. Leur nid occupe tout un plateau de bureaux, et ils ne semblent pas aimer les visiteurs.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Chasser',
        hint: 'De la viande pour des semaines, des becs longs comme un bras',
        outcomes: [
          outcome('hunt', 75, 'La chasse dure tout l\'après-midi. Le soir, la viande sèche au-dessus des feux.', resources({ mushroom: range(600, 900) })),
          outcome('wounds', 25, 'Les oiseaux se défendent en groupe. Vos troupes battent en retraite avec des blessés.', loss(0.1)),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Attendre la nuit',
        hint: 'Les oiseaux dorment, les œufs non gardés',
        outcomes: [ outcome('night', 1, 'À la nuit tombée, vos troupes montent sans bruit et redescendent avec des œufs.', delay(30), resources({ mushroom: range(300, 500) })) ],
      },
      leave('Laisser les oiseaux'),
    ],
  },
]
