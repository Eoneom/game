import { FactionCode } from '#core/faction/constant/code'
import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { TroopCode } from '#core/troop/constant/code'
import { Terrain } from '#core/world/value/terrain'
import {
  delay,
  fragment,
  guardian,
  leave,
  loss,
  outcome,
  range,
  relicDig,
  resources,
  skirmish,
} from '#content/exploration/build'
import type {
  ChainDefinition,
  FragmentDefinition,
} from '#content/exploration/schema'

/**
 * « L'Encensoir de la Première Cendre » (slice 051 §6.4): guarded excavation chain, 6 fragments, started only at the
 * Autels des cendres (tier ≥ 2), Liturgie des cendres flavour.
 */
export const FIRST_ASH_CENSER_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.first_ash_censer.1',
    arc: 'first_ash_censer',
    order: 1,
    title: 'Psaume de la cendre, verset I',
    source: 'Psautier de la Liturgie des cendres, An 9',
    text: 'Au commencement de l\'après, il y eut la Première Cendre. / Elle tomba la première nuit, quand le monde brûla pour guérir de sa fièvre. / Mère Ocre la recueillit dans ses mains nues, et ses mains ne brûlèrent pas. / Elle la déposa dans l\'encensoir, et l\'encensoir ne refroidit plus. / Chantez, fidèles, la Première Cendre. / Chantez l\'encensoir qui ne refroidit pas. [En marge, une indication de pèlerinage :] premier autel, abandonné depuis la grande dispute, à {distance} lieues {direction}, vers ({x}, {y}).',
  },
  {
    id: 'frag.first_ash_censer.2',
    arc: 'first_ash_censer',
    order: 2,
    title: 'Confession d\'un pèlerin',
    source: 'Confession recueillie à l\'autel, An 14',
    text: 'Je confesse que j\'étais là, la première nuit. Je n\'étais pas croyant, je n\'étais rien, un employé de nuit dans un entrepôt. Quand les cellules ont brûlé, le ciel est devenu rouge et la cendre est tombée comme une neige chaude. J\'ai vu une femme aux cheveux gris de cendre qui la ramassait à pleines mains et la mettait dans un boîtier de métal. Elle ne pleurait pas. Elle chantait. Plus tard, on l\'a appelée Mère Ocre. Je l\'ai suivie. Je confesse que j\'ai peur de l\'encensoir. Les pèlerins font halte à {distance} lieues {direction} d\'ici, vers ({x}, {y}).',
  },
  {
    id: 'frag.first_ash_censer.3',
    arc: 'first_ash_censer',
    order: 3,
    title: 'Carte gravée sur os',
    source: 'Fémur gravé, halte des pèlerins, An 20',
    relic_hint: 'first_ash_censer',
    text: '[Gravé au clou sur toute la longueur d\'un fémur, en lettres minuscules :] De l\'autel à la halte, trois jours. De la halte à l\'ossuaire du col, à {distance} lieues {direction}, vers ({x}, {y}), deux jours. De l\'ossuaire au four blanc, un jour. Du four blanc à la fosse, nul ne le dit. [Autour de la tête de l\'os, une phrase en spirale :] Mère Ocre a dit : « Là où brûle l\'encens, les fidèles viennent. » Que l\'encens brûle longtemps. Que le chemin reste ouvert.',
  },
  {
    id: 'frag.first_ash_censer.4',
    arc: 'first_ash_censer',
    order: 4,
    title: 'Rapport Ostrel : combustion anormale',
    source: 'Rapport interne Ostrel, An −2',
    text: 'RAPPORT D\'ANALYSE — RÉSIDUS DE CELLULES À PLASMA (incinérateur de site). Les poussières issues de la combustion des cellules usagées présentent une luminescence persistante. Mesure à J+40 : aucune baisse. Température de surface : 6 °C au-dessus de l\'ambiante, constante. La matière ne se consume pas. Elle ne refroidit pas. Aucune explication à ce stade. Recommandation : stocker les résidus à part, ne pas les répandre. [Note de bas de page :] échantillons de référence conservés à l\'incinérateur, à {distance} lieues {direction}, vers ({x}, {y}). Ne pas manipuler à mains nues.',
  },
  {
    id: 'frag.first_ash_censer.5',
    arc: 'first_ash_censer',
    order: 5,
    title: 'Dernière homélie de Mère Ocre',
    source: 'Homélie transcrite, Liturgie des cendres, An 31',
    text: 'Mes enfants, je suis vieille et l\'encensoir est lourd. Je ne le porterai plus. Je vais le rendre à la terre, là où la première cendre est tombée, et vous ne le chercherez pas. Ceux qui le portent ne trouvent pas la paix, et je veux la paix pour vous. Gardez les psaumes, gardez les cloches, gardez la cendre au front. Si un jour quelqu\'un le déterre, ne le maudissez pas. Il aura fait le chemin, comme nous. [Ajout d\'un scribe :] Mère Ocre est partie seule vers la fosse, à {distance} lieues {direction}, vers ({x}, {y}). Elle n\'est pas revenue.',
  },
  {
    id: 'frag.first_ash_censer.6',
    arc: 'first_ash_censer',
    order: 6,
    title: 'Inscription sur l\'encensoir',
    source: 'Inscription gravée, An 1',
    text: '[Gravé à l\'intérieur du couvercle, d\'une main sûre :] Cendre de la première nuit. Recueillie par celle qu\'on appellera Ocre. / Ne pas ouvrir. Ne pas éteindre. / Qui le porte sera cherché. [Sur le fond, plus petit, en lettres moulées, presque effacées :] Boîtier de cellule à plasma, modèle civil, lot 7. Ostrel. Garantie deux ans.',
  },
]

const GUARDIANS = [
  guardian(TroopCode.PENITENT_HORDE, 120),
  guardian(TroopCode.HEMORRHAGE_CULTIST, 40),
  guardian(TroopCode.CINDER_TITAN, 6),
]

export const FIRST_ASH_CENSER_CHAIN: ChainDefinition = {
  id: 'first_ash_censer',
  relic: 'first_ash_censer',
  acquisition: 'excavate',
  title: 'L\'Encensoir de la Première Cendre',
  faction_flavour: FactionCode.THE_ASH_LITURGY,
  steps: [
    {
      step: 1,
      fragment_id: 'frag.first_ash_censer.1',
      site_type: 'trace',
      site_name: 'Autel abandonné',
      anchor: { distance: range(8, 12) },
    },
    {
      step: 2,
      fragment_id: 'frag.first_ash_censer.2',
      site_type: 'trace',
      site_name: 'Halte des pèlerins',
      anchor: { distance: range(10, 14) },
      event: {
        id: 'evt.first_ash_censer.02',
        site_type: 'trace',
        title: 'L\'autel abandonné',
        text: 'Un autel de ferraille soudée au milieu d\'un cercle de pierres. Des cloches pendent à des perches, sans battant. Quand le vent passe, elles sonnent quand même, un son creux et bas. Sur l\'autel, des bols de cendre froide.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Écouter le vent dans les cloches',
            hint: 'Attendre que le vent tourne',
            outcomes: [ outcome('bells', 1, 'Une cloche finit par tinter autrement que les autres. Un rouleau de papier est glissé à l\'intérieur, contre la paroi.', fragment('frag.first_ash_censer.2')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Renverser l\'autel',
            hint: 'Les fidèles ne sont jamais loin d\'un autel',
            outcomes: [
              outcome('topple', 1, 'L\'autel bascule dans un fracas de ferraille ; des fidèles surgissent des ruines, le front gris.', skirmish({
                guardians: [ guardian(TroopCode.PENITENT_HORDE, 15) ],
                on_win: [
                  resources({ plasma: range(150, 250) }),
                  fragment('frag.first_ash_censer.2'),
                ],
              })),
            ],
          },
          leave('Laisser les cloches sonner'),
        ],
      },
    },
    {
      step: 3,
      fragment_id: 'frag.first_ash_censer.3',
      site_type: 'trace',
      site_name: 'Ossuaire du col',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.first_ash_censer.03',
        site_type: 'trace',
        title: 'La halte des pèlerins',
        text: 'Un campement sous un pont effondré. Les braises sont encore tièdes, les sacs posés en rond autour du foyer. Les pèlerins ne sont pas loin : on entend leurs cloches quelque part derrière la colline.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Fouiller les sacs',
            hint: 'Vite, avant qu\'ils reviennent',
            outcomes: [ outcome('bags', 1, 'Dans les sacs, des bols, de la cendre, des chapelets de rondelles. Et un os long, entièrement gravé.', fragment('frag.first_ash_censer.3')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Attendre leur retour',
            hint: 'Ils seront nombreux et ne parlent pas aux étrangers',
            outcomes: [
              outcome('wait', 1, 'Les pèlerins reviennent au crépuscule. Ils ne répondent pas aux questions ; ils lèvent leurs armes.', skirmish({
                guardians: [ guardian(TroopCode.PENITENT_HORDE, 20) ],
                on_win: [
                  resources({ plasma: range(200, 300) }),
                  fragment('frag.first_ash_censer.3'),
                ],
              })),
            ],
          },
          leave('Contourner le campement'),
        ],
      },
    },
    {
      step: 4,
      fragment_id: 'frag.first_ash_censer.4',
      site_type: 'trace',
      site_name: 'Incinérateur d\'Ostrel',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.first_ash_censer.04',
        site_type: 'trace',
        title: 'L\'ossuaire du col',
        text: 'Une grotte au sommet du col, fermée par un mur de crânes peints à la cendre. Des marques grises partent du mur et descendent la pente, comme un chemin tracé du doigt. Derrière les crânes, on devine un passage.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Suivre les marques',
            hint: 'Ne pas toucher aux morts',
            outcomes: [ outcome('marks', 1, 'Les marques mènent à une niche creusée sous un surplomb. Une boîte de métal y est cachée, avec un rapport à l\'en-tête à demi effacé.', fragment('frag.first_ash_censer.4')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Briser le mur d\'os',
            hint: 'Le mur est fragile, la grotte un peu moins',
            outcomes: [ outcome('wall', 1, 'Le mur s\'écroule et une partie de la voûte avec ; il y a des blessés. Dans le passage, des offrandes de cellules, et une boîte de métal.', loss(0.1), resources({ plasma: range(150, 300) }), fragment('frag.first_ash_censer.4')) ],
          },
          leave('Laisser les morts en paix'),
        ],
      },
    },
    {
      step: 5,
      fragment_id: 'frag.first_ash_censer.5',
      site_type: 'dig',
      site_name: 'Fosse de la Première Cendre',
      anchor: { distance: range(12, 16) },
      event: {
        id: 'evt.first_ash_censer.05',
        site_type: 'trace',
        title: 'Le four blanc',
        text: 'Un incinérateur industriel au milieu d\'une cour carrelée de blanc. La cheminée est froide depuis longtemps, mais la cendre au fond du four est tiède, et elle luit faiblement dans le noir. Des bougies de cire noire entourent l\'entrée.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Tamiser les cendres',
            hint: 'Lent, avec des gants',
            outcomes: [ outcome('sift', 1, 'Il faut tamiser des seaux entiers. Au fond du dernier, une feuille pliée dans un étui de verre.', delay(40), fragment('frag.first_ash_censer.5')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Rallumer le four',
            hint: 'La chaleur fera remonter ce qui est enfoui',
            outcomes: [ outcome('relight', 1, 'Le four ronfle, la cendre se soulève et brûle ceux qui sont trop près. Quand elle retombe, des éclats de cellules luisent dans la grille, avec un étui de verre.', loss(0.15), resources({ plasma: range(250, 400) }), fragment('frag.first_ash_censer.5')) ],
          },
          leave('Laisser le four éteint'),
        ],
      },
    },
    {
      step: 6,
      fragment_id: 'frag.first_ash_censer.6',
    },
  ],
  dig_event: {
    id: 'evt.first_ash_censer.06',
    site_type: 'dig',
    title: 'La fosse de la Première Cendre',
    text: 'Une fosse ronde au milieu d\'une plaine grise. Autour, des centaines de fidèles en cercle, immobiles, le front couvert de cendre. Des géants de braise se tiennent parmi eux et l\'air tremble de chaleur. Au fond de la fosse, quelque chose rougeoie sous la terre.',
    weight: 1,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Attaquer les gardiens',
        hint: 'Frapper fort, d\'un seul coup',
        outcomes: [
          outcome('charge', 1, 'Vos troupes chargent le cercle des fidèles. Les cloches se mettent à sonner toutes ensemble.', skirmish({
            guardians: GUARDIANS,
            strategy: CombatStrategy.OPENING_STRIKE,
            on_win: [
              fragment('frag.first_ash_censer.6'),
              relicDig('first_ash_censer'),
            ],
          })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Attaquer à l\'aube',
        hint: 'Attendre l\'aube et tenir la ligne',
        outcomes: [
          outcome('dawn', 1, 'À l\'aube, les fidèles chantent, les yeux fermés. Vos troupes avancent en ligne serrée.', delay(60), skirmish({
            guardians: GUARDIANS,
            strategy: CombatStrategy.HOLD_THE_LINE,
            on_win: [
              fragment('frag.first_ash_censer.6'),
              relicDig('first_ash_censer'),
            ],
          })),
        ],
      },
      leave('Ne pas approcher de la fosse'),
    ],
  },
}
