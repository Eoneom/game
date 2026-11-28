import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import {
  chainStart,
  guardian,
  leave,
  lore,
  loss,
  needsFragments,
  outcome,
  range,
  recruits,
  resources,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Autel des cendres » (slice 051 §3), tier 2 or 3 only. */
export const ASH_ALTAR_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.ash_altar.01',
    site_type: 'ash_altar',
    title: 'Les cloches de cendre',
    text: 'Au crépuscule, des fidèles en robes grises tournent autour de l\'autel en chantant. Ils plongent les mains dans des bols de cendre et s\'en marquent le front. À chaque tour, une cloche sonne, une seule note, toujours la même. Ils n\'ont pas vu vos troupes. Ou ils font semblant.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Disperser les fidèles',
        hint: 'Ils sont armés, et pas seulement de cendre',
        outcomes: [
          outcome('scatter', 1, 'Les chants se changent en cris ; les fidèles sortent des lames de sous leurs robes.', skirmish({
            guardians: [
              guardian(TroopCode.PENITENT_HORDE, 25),
              guardian(TroopCode.HEMORRHAGE_CULTIST, 5),
            ],
            on_win: [
              resources({ plasma: range(200, 400) }),
              chainStart('first_ash_censer'),
            ],
          })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Observer la cérémonie',
        hint: 'Écouter les paroles du chant, de loin',
        outcomes: [
          outcome('psalm', 60, 'Quand les fidèles repartent, l\'un d\'eux laisse tomber une feuille couverte de versets.', chainStart('first_ash_censer')),
          outcome('relic', 40, 'Au pied de l\'autel, les fidèles ont laissé une offrande : un vieux document roussi, posé sur la cendre.', lore('last_years')),
        ],
      },
      leave('Laisser les fidèles chanter'),
    ],
  },
  {
    id: 'evt.ash_altar.02',
    site_type: 'ash_altar',
    title: 'L\'offrande',
    text: 'Des coupes de métal sont alignées sur l\'autel, pleines d\'une cendre qui luit doucement, comme des braises froides. Des noms sont gravés sur le rebord de chacune. Les fidèles les ont laissées pour les morts du Grand Feu. Il n\'y a personne. Pour le moment.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Prendre une seule coupe',
        hint: 'Une coupe de moins, personne ne la comptera',
        outcomes: [ outcome('one', 1, 'Vos troupes emportent une coupe. La cendre luisante est du plasma réduit en poudre.', resources({ plasma: range(150, 250) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Vider l\'autel',
        hint: 'Toutes les coupes, et partir vite',
        outcomes: [
          outcome('all', 50, 'Toutes les coupes sont vides avant que la cloche ne sonne.', resources({ plasma: range(400, 600) })),
          outcome('faithful', 50, 'La cloche sonne pendant que vos troupes remplissent les sacs. Les fidèles reviennent.', resources({ plasma: range(400) }), skirmish({
            guardians: [ guardian(TroopCode.PENITENT_HORDE, 20) ],
            on_win: [ { kind: 'nothing' } ],
          })),
        ],
      },
      leave('Ne pas toucher aux offrandes'),
    ],
  },
  {
    id: 'evt.ash_altar.03',
    site_type: 'ash_altar',
    title: 'Le pèlerin enchaîné',
    text: 'Un homme est enchaîné au pied de l\'autel, la peau grise de cendre. Il supplie qu\'on le détache, puis, d\'un coup, se met à prêcher : le monde avait la fièvre, dit-il, et il a fallu le brûler pour le guérir. Il pleure en le disant.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Le libérer',
        hint: 'Il saura peut-être vous être utile',
        outcomes: [
          outcome('freed', 70, 'Le pèlerin et deux compagnons cachés derrière l\'autel décident de suivre vos troupes.', recruits(TroopRole.FOUNDER, 1, 2)),
          outcome('verses', 30, 'Libéré, le pèlerin suit vos troupes et vous confie une feuille de versets qu\'il gardait sous sa chemise.', recruits(TroopRole.FOUNDER, 1, 2), chainStart('first_ash_censer')),
        ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'L\'interroger sans ménagement',
        hint: 'Il en sait plus qu\'il ne le dit',
        outcomes: [ outcome('talk', 1, 'Le pèlerin finit par indiquer une cachette sous l\'autel, puis se tait pour de bon.', lore('last_years')) ],
      },
      leave('Passer son chemin'),
    ],
  },
  {
    id: 'evt.ash_altar.04',
    site_type: 'ash_altar',
    title: 'La bouche d\'ombre',
    text: 'L\'autel est bâti sur la bouche d\'un puits de refroidissement. Le campus qu\'il servait a brûlé : il n\'en reste que des murs noirs et des grilles fondues. Le puits, lui, respire encore. Il exhale une cendre tiède qui monte de très, très loin.',
    weight: 10,
    conditions: [ needsFragments('last_years', 2) ],
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Descendre une sonde',
        hint: 'Une lampe et un crochet au bout d\'une longue corde',
        outcomes: [ outcome('probe', 1, 'Le crochet remonte une sacoche de cuir accrochée à une échelle de service.', lore('last_years')) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Descendre soi-même',
        hint: 'Ce que le puits garde ne remontera pas tout seul',
        outcomes: [
          outcome('vault', 50, 'Au fond du puits, une salle de service a résisté au feu. Des documents et des cellules attendent sur une table.', lore('last_years'), resources({ plasma: range(500) })),
          outcome('ash', 50, 'La cendre s\'épaissit à mi-hauteur, brûlante. La corde ne remonte pas tout le monde.', loss(0.25)),
        ],
      },
      leave('S\'éloigner du puits'),
    ],
  },
]
