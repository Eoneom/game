import { TroopCode } from '#core/troop/constant/code'
import {
  chainStart,
  delay,
  guardian,
  leave,
  lore,
  loss,
  outcome,
  range,
  resources,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Dépôt militaire » (slice 051 §3). */
export const DEPOT_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.depot.01',
    site_type: 'depot',
    title: 'Le champ de mines',
    text: 'Des panneaux triangulaires rouillés, une tête de mort à demi effacée, des cratères alignés comme des trous de golf. Au-delà, un hangar vert olive intact, porte entrouverte. Entre les deux, cent mètres d\'herbe haute où personne n\'a marché depuis longtemps.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Déminer pas à pas',
        hint: 'Des heures à plat ventre, mais un chemin sûr',
        outcomes: [ outcome('clear', 1, 'Un chemin balisé de chiffons mène au hangar. Il est plein de bâches et de caisses vides récupérables.', delay(40), resources({ plastic: range(600, 900) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Foncer vers le hangar',
        hint: 'Les mines ont soixante ans, elles ne marchent peut-être plus',
        outcomes: [
          outcome('dash', 60, 'Personne ne saute. Le hangar regorge de matériel sous bâche.', resources({ plastic: range(1000, 1500) })),
          outcome('blast', 40, 'Certaines marchaient encore. Vos troupes atteignent le hangar avec des blessés et en rapportent ce qu\'elles peuvent.', loss(0.2), resources({ plastic: range(500) })),
        ],
      },
      leave('Faire le tour du champ'),
    ],
  },
  {
    id: 'evt.depot.02',
    site_type: 'depot',
    title: 'Caisses d\'armement',
    text: 'Des caisses de munitions empilées jusqu\'au plafond, au pochoir militaire. Sur certaines, un fil fin court d\'une poignée à l\'autre et disparaît dans le mur. D\'autres ont été ouvertes et vidées à la hâte, il y a très longtemps.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Inventorier sans toucher',
        hint: 'Ne prendre que les caisses sans fil',
        outcomes: [
          outcome('count', 1, 'Vos troupes emportent les caisses sans fil : douilles en polymère, cellules de visée, chargeurs.', resources({
            plastic: range(400, 600),
            plasma: range(80, 120),
          })) 
        ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Ouvrir les caisses',
        hint: 'Les fils sont peut-être là pour faire peur',
        outcomes: [
          outcome('loot', 70, 'Les fils n\'étaient reliés à rien. Les caisses scellées sont les mieux garnies.', resources({
            plastic: range(800, 1200),
            plasma: range(150, 250),
          })),
          outcome('wired', 30, 'Un fil était relié à quelque chose. L\'explosion souffle la moitié de la réserve.', loss(0.15)),
        ],
      },
      leave('Refermer le hangar'),
    ],
  },
  {
    id: 'evt.depot.03',
    site_type: 'depot',
    title: 'Le registre du quartier-maître',
    text: 'Dans un bureau de préfabriqué, un gros registre relié est enchaîné au bureau. Chaque entrée et chaque sortie y sont notées à la main, d\'une écriture penchée. Sous le bureau, un petit coffre militaire, scellé à la cire.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Recopier le registre',
        hint: 'Lire les dernières pages avant tout',
        outcomes: [
          outcome('last_pages', 60, 'Les dernières entrées ne parlent plus de munitions. L\'une d\'elles renvoie à un dossier glissé dans la reliure.', chainStart('any')),
          outcome('entries', 40, 'Vos éclaireurs recopient les dernières pages. Elles racontent une routine qui ne se savait pas finissante.', lore('before')),
        ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Emporter registre et coffre',
        hint: 'Couper la chaîne, briser la cire, lire plus tard',
        outcomes: [
          outcome('both', 50, 'Le coffre contient des cellules de rechange. Dans la reliure du registre, un dossier plié en quatre.', resources({ plasma: range(150, 300) }), chainStart('any')),
          outcome('cells', 50, 'Le coffre contient des cellules de rechange ; le registre n\'est qu\'un registre.', resources({ plasma: range(150, 300) })),
        ],
      },
      leave('Laisser le registre à sa chaîne'),
    ],
  },
  {
    id: 'evt.depot.04',
    site_type: 'depot',
    title: 'La sentinelle automatique',
    text: 'Au milieu de la cour, une sentinelle automatique pivote lentement sur son socle, une tourelle vissée sur le dos. Toutes les douze secondes, elle balaye la cour d\'un faisceau rouge. Son champ ne descend pas tout à fait jusqu\'au sol.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Neutraliser la sentinelle',
        hint: 'Elle garde quelque chose, et elle ne sera pas seule',
        outcomes: [
          outcome('fight', 1, 'Vos troupes ouvrent le feu ; d\'autres machines sortent des hangars.', skirmish({
            guardians: [ guardian(TroopCode.WAR_MACHINE, 8) ],
            on_win: [
              resources({
                plasma: range(300, 500),
                plastic: range(600, 900),
              }),
            ],
          })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Ramper sous son champ',
        hint: 'Une cour à traverser à plat ventre',
        outcomes: [
          outcome('crawl', 60, 'Vos éclaireurs passent sous le faisceau et vident un hangar sans que la sentinelle s\'en aperçoive.', resources({ plastic: range(400, 700) })),
          outcome('spotted', 40, 'Quelqu\'un a levé la tête trop tôt. La tourelle tire avant que tout le monde soit à couvert.', loss(0.1)),
        ],
      },
      leave('Rester hors de portée'),
    ],
  },
]
