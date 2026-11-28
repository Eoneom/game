import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import {
  depleteSite,
  guardian,
  leave,
  lore,
  loss,
  needsRole,
  outcome,
  range,
  recruits,
  resources,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Bunker effondré » (slice 051 §3). */
export const BUNKER_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.bunker.01',
    site_type: 'bunker',
    title: 'La porte qui respire',
    text: 'La porte blindée est entrouverte d\'un doigt. Toutes les dix secondes, elle souffle un air tiède qui sent l\'huile chaude et la poussière. Quelque part au fond, une machine tourne encore. Une grille d\'aération rouillée court le long de la pente, assez large pour un homme qui rampe.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Forcer la porte blindée',
        hint: 'Risqué, mais le stock est peut-être intact',
        requires: [ needsRole(TroopRole.COMBAT, 1) ],
        requirement_text: 'Il faut au moins 1 unité de combat',
        outcomes: [
          outcome('stock', 50, 'La porte cède dans un hurlement de métal. Derrière, des étagères pleines : bâches roulées, tuyaux, sacs de champignons séchés.', resources({
            plastic: range(800, 1400),
            mushroom: range(600, 1000),
          })),
          outcome('trap', 30, 'La porte retombe sur ses gonds au mauvais moment. Vos troupes dégagent les blessés et ne sauvent qu\'une partie du stock.', loss(0.15), resources({ plastic: range(400) })),
          outcome('log', 20, 'La machine du fond n\'est qu\'un ventilateur. Sur la table de garde, un classeur a survécu à l\'humidité.', lore('before')),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Passer par la gaine d\'aération',
        hint: 'Lent et étroit : on ne ramène que ce qu\'on porte',
        outcomes: [
          outcome('crawl', 70, 'La gaine débouche sur une réserve. Vos éclaireurs ressortent les bras chargés de plastique roulé.', resources({ plastic: range(300, 600) })),
          outcome('papers', 30, 'La gaine passe au-dessus d\'un bureau. Entre deux lattes, des feuilles imprimées attendent depuis soixante ans.', lore('before')),
        ],
      },
      leave('Laisser le bunker à d\'autres'),
    ],
  },
  {
    id: 'evt.bunker.02',
    site_type: 'bunker',
    title: 'Les rations de l\'An −1',
    text: 'Une réserve de rations scellées, rangées par date. La dernière étiquette dit « An −1 ». La plupart des boîtes sont intactes ; certaines ont gonflé et suintent un peu sur l\'étagère.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Tout emporter',
        hint: 'Plus de vivres, au risque d\'en avaler une mauvaise',
        outcomes: [
          outcome('haul', 70, 'Vos troupes vident la réserve jusqu\'à la dernière boîte.', resources({ mushroom: range(1000, 1500) })),
          outcome('sick', 30, 'Une boîte gonflée a été ouverte au bivouac. Plusieurs hommes ne se relèvent pas le lendemain.', resources({ mushroom: range(800) }), loss(0.1)),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Trier ce qui est sain',
        hint: 'Moins de vivres, mais aucune surprise',
        outcomes: [ outcome('sorted', 1, 'Boîte par boîte, vos troupes écartent tout ce qui a gonflé et emportent le reste.', resources({ mushroom: range(500, 800) })) ],
      },
      leave('Ne toucher à rien'),
    ],
  },
  {
    id: 'evt.bunker.03',
    site_type: 'bunker',
    title: 'Le journal du gardien',
    text: 'Dans le poste de garde, un squelette est assis sur une chaise de bureau, la tête contre le mur. Un carnet repose sur ses genoux, ouvert. Derrière lui, un escalier descend vers les niveaux inférieurs ; on entend l\'eau goutter très loin en bas.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Lire sur place',
        hint: 'Le carnet tient à peine, mieux vaut ne pas le déplacer',
        outcomes: [ outcome('read', 1, 'Vos éclaireurs recopient le carnet page par page, à la lampe.', lore('before')) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Fouiller les niveaux inférieurs',
        hint: 'Les étages du bas n\'ont jamais été pillés, mais le béton travaille',
        outcomes: [
          outcome('cells', 60, 'Au niveau −3, des caisses de cellules d\'appoint encore chargées attendent sous une bâche.', resources({ plasma: range(200, 350) })),
          outcome('collapse', 40, 'Une dalle se fend au-dessus de l\'escalier. Vos troupes remontent en courant ; le bunker s\'effondre derrière elles.', loss(0.1), depleteSite()),
        ],
      },
      leave('Laisser le gardien en paix'),
    ],
  },
  {
    id: 'evt.bunker.04',
    site_type: 'bunker',
    title: 'Les occupants',
    text: 'Le bunker est habité. Des silhouettes maigres se tiennent derrière des sacs de sable, de vieux fusils pointés sur vos troupes. Une femme crie qu\'ils n\'ont rien à donner. Derrière elle, un enfant regarde par une meurtrière.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Les déloger',
        hint: 'Ils sont nombreux, mais mal armés',
        outcomes: [
          outcome('assault', 1, 'Vos troupes donnent l\'assaut ; les occupants se battent pour chaque couloir.', skirmish({
            guardians: [ guardian(TroopCode.PENITENT_HORDE, 15) ],
            on_win: [
              resources({
                plastic: range(700, 1100),
                mushroom: range(700, 1100),
              }),
            ],
          })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Négocier le passage',
        hint: 'Ils ont peut-être plus besoin d\'un toit que de leurs fusils',
        outcomes: [ outcome('deal', 1, 'Après une longue palabre, quelques occupants choisissent de suivre vos troupes. Ils partagent ce qu\'ils avaient mis de côté.', recruits(TroopRole.SCOUT, 2, 5), resources({ mushroom: range(200, 400) })) ],
      },
      leave('Repartir sans un mot'),
    ],
  },
  {
    id: 'evt.bunker.05',
    site_type: 'bunker',
    title: 'Le générateur',
    text: 'Dans le noir, un générateur à plasma ronronne. Sa coque est tiède, un voyant vert clignote au rythme d\'un cœur lent. Sur la plaque, quelqu\'un a gratté au couteau : « NE PAS COUPER ».',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Le démonter',
        hint: 'Le cœur de la machine vaut cher, si elle se laisse faire',
        outcomes: [
          outcome('core', 75, 'Le voyant s\'éteint, la machine se tait. Vos troupes emportent la cellule centrale.', resources({ plasma: range(200, 400) })),
          outcome('arc', 25, 'Un arc bleu jaillit du boîtier au premier coup de clé. L\'odeur d\'ozone reste longtemps dans le couloir.', loss(0.2)),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Siphonner le réservoir',
        hint: 'Peu de chose, sans toucher au cœur',
        outcomes: [ outcome('tank', 1, 'Vos troupes vident le réservoir d\'appoint et laissent la machine tourner.', resources({ plasma: range(80, 150) })) ],
      },
      leave('Laisser la machine tourner'),
    ],
  },
]
