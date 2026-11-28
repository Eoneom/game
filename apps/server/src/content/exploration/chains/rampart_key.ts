import { FactionCode } from '#core/faction/constant/code'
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
  resources,
  skirmish,
} from '#content/exploration/build'
import type {
  ChainDefinition,
  FragmentDefinition,
} from '#content/exploration/schema'

/** « La Clé du Protocole Rempart » (slice 051 §6.3): rebuild chain, 7 fragments, Act I, Bastion flavour. */
export const RAMPART_KEY_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.rampart_key.1',
    arc: 'rampart_key',
    order: 1,
    title: 'Ordre de mission, 4e Régiment de garde',
    source: 'Ordre de mission, état-major, An −6',
    text: 'ORDRE DE MISSION N° 118. Destinataire : 4e Régiment de garde, commandant A. Marchetti. En application du Protocole Rempart, les campus Ostrel-0, Ostrel-3 et Ostrel-6 sont déclarés sites vitaux à compter de ce jour. Le régiment en assure la protection permanente : clôtures, accès, alimentation. Les civils ne sont pas autorisés à franchir les périmètres, y compris en cas d\'alerte chaleur. Les agents Ostrel conservent un accès libre. Prise de poste immédiate au poste de garde Est, à {distance} lieues {direction}, vers ({x}, {y}). Exécution sans délai. [Signature et tampon de l\'état-major.]',
  },
  {
    id: 'frag.rampart_key.2',
    arc: 'rampart_key',
    order: 2,
    title: 'Registre des rondes',
    source: 'Registre du poste de garde Est, An −4',
    text: 'Nuit du 12. Ronde de 23 h : RAS. Ronde de 1 h : une centaine de personnes à la clôture nord, des familles. Il fait encore 38 °C. Ils demandent à entrer dans les halls climatisés. Refusé, conformément aux ordres. Ronde de 3 h : la foule s\'est dispersée, deux blessés légers côté civil. Ronde de 5 h : RAS. Rappel du sergent : interdiction absolue d\'entrer dans la salle froide, même pendant une ronde. Seuls les agents Ostrel y vont. Relève assurée par la casemate 12, à {distance} lieues {direction}, vers ({x}, {y}). Visa : Sgt Ledoux.',
  },
  {
    id: 'frag.rampart_key.3',
    arc: 'rampart_key',
    order: 3,
    title: 'Note du commandant A. Marchetti',
    source: 'Note de service, A. Marchetti, An −3',
    text: 'Note aux officiers. L\'état-major nous confie un module de commande, référence K-Rempart, que les hommes appellent déjà « la clé ». Branchée sur le réseau d\'un site vital, elle en verrouille tout : les portes, l\'alimentation, les communications. Plus rien n\'entre ni ne sort tant qu\'elle n\'a pas été retirée. Elle ne quitte jamais ma ceinture. Je vous demande de ne pas en parler hors du régiment, et de ne pas plaisanter avec. Les procédures d\'activation sont au centre de transmissions, à {distance} lieues {direction}, vers ({x}, {y}). A. Marchetti, commandant.',
  },
  {
    id: 'frag.rampart_key.4',
    arc: 'rampart_key',
    order: 4,
    title: 'Message intercepté, nuit de l\'Effondrement',
    source: 'Bande de transmission, centre du régiment, An 0',
    text: '[Bande magnétique, 23 h 52.] — Rempart à Marchetti. Ordre de verrouillage immédiat d\'Ostrel-0. Je répète : verrouillage immédiat. — Ici Marchetti. L\'équipe de nuit est encore à l\'intérieur. Quarante personnes. — Ordre confirmé. Le site doit être isolé. Exécution. — […] — Ici Marchetti. Bien reçu. Verrouillage effectué à 23 h 58. [Quatre minutes de silence sur la bande.] — Marchetti à tous les postes. Repli sur le dépôt souterrain, à {distance} lieues {direction}, vers ({x}, {y}). Personne ne retourne à Ostrel-0. Personne.',
  },
  {
    id: 'frag.rampart_key.5',
    arc: 'rampart_key',
    order: 5,
    title: 'Inventaire : module K-Rempart (démonté)',
    source: 'Inventaire du dépôt souterrain, An 2',
    relic_hint: 'rampart_key',
    text: 'INVENTAIRE — MODULE K-REMPART (DÉMONTÉ). Boîtier de commande : 1, vidé. Treillis mémoire en verre : 1, emballé à part. Connectique : 4 câbles. Capteur d\'approche : 1, retiré. Sur ordre du commandant, chaque pièce est confiée à un dépôt différent. Aucune liste complète ne doit exister. [Sous le tableau, à la main, signé A. M. :] « Gardez le capteur loin du treillis. Le Rempart voit venir. Il l\'a toujours fait. Il savait qui approchait d\'une porte avant que la porte le sache. » Les gardiens prêtent serment à la chapelle du régiment, à {distance} lieues {direction}, vers ({x}, {y}).',
  },
  {
    id: 'frag.rampart_key.6',
    arc: 'rampart_key',
    order: 6,
    title: 'Serment du Bastion',
    source: 'Gravure murale, chapelle du régiment, An 5',
    text: 'Nous, survivants du 4e Régiment de garde, qui avons fermé les portes d\'Ostrel-0 sur ceux qui étaient dedans, / nous jurons de ne plus jamais fermer une porte sur personne. / Nous jurons de garder les pièces de la clé séparées, / et de ne jamais la reconstituer tant que la salle froide tourne. / Nous jurons de défendre ceux qui frappent à nos murs. / Ce sera notre ordre. Ce sera notre bastion. [Suivent soixante-trois noms. Sous le dernier, une flèche gravée : le bunker de commandement, à {distance} lieues {direction}, vers ({x}, {y}).]',
  },
  {
    id: 'frag.rampart_key.7',
    arc: 'rampart_key',
    order: 7,
    title: 'Schéma complet de la Clé',
    source: 'Plans techniques, 4e Régiment de garde, An −3',
    text: 'MODULE K-REMPART — SCHÉMA DE MONTAGE. Le cœur du module est un treillis mémoire en verre, gravé couche par couche. Il contient les codes d\'accès de toutes les portes, de tous les tableaux électriques et de tous les réseaux des campus déclarés sites vitaux. Il ne les oublie pas. Il se souvient de chaque serrure. Montage : boîtier, treillis, capteur d\'approche, connectique, dans cet ordre. Temps estimé pour un atelier qualifié : seize heures. [Au crayon rouge, en travers de la page :] Ne pas reconstituer. — Le Bastion.',
  },
]

export const RAMPART_KEY_CHAIN: ChainDefinition = {
  id: 'rampart_key',
  relic: 'rampart_key',
  acquisition: 'rebuild',
  title: 'La Clé du Protocole Rempart',
  faction_flavour: FactionCode.THE_BASTION_ORDER,
  steps: [
    {
      step: 1,
      fragment_id: 'frag.rampart_key.1',
      site_type: 'trace',
      site_name: 'Poste de garde Est',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
    },
    {
      step: 2,
      fragment_id: 'frag.rampart_key.2',
      site_type: 'trace',
      site_name: 'Casemate 12',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
          Terrain.FOREST,
          Terrain.MARSH,
        ],
      },
      event: {
        id: 'evt.rampart_key.02',
        site_type: 'trace',
        title: 'Le poste de garde Est',
        text: 'Une guérite de béton devant un portail rouillé, des barbelés affaissés sur des kilomètres. Sur le bureau, sous une vitre fendue, un registre est resté ouvert. Derrière la guérite, la porte de l\'armurerie est fermée, et une sentinelle automatique dort à côté, voyant orange allumé.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Lire le registre',
            hint: 'Ne toucher à rien d\'autre',
            outcomes: [ outcome('register', 1, 'Vos troupes lisent le registre sans réveiller la sentinelle. Les dernières pages parlent de relèves, et de chaleur.', fragment('frag.rampart_key.2')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Forcer l\'armurerie',
            hint: 'La sentinelle se réveillera, l\'armurerie est peut-être pleine',
            outcomes: [
              outcome('armoury', 1, 'Au premier coup sur la porte, la sentinelle s\'éveille ; d\'autres machines sortent des baraquements.', skirmish({
                guardians: [ guardian(TroopCode.WAR_MACHINE, 8) ],
                on_win: [
                  resources({
                    plastic: range(400, 700),
                    plasma: range(100, 200),
                  }),
                  fragment('frag.rampart_key.2'),
                ],
              })),
            ],
          },
          leave('Laisser le portail fermé'),
        ],
      },
    },
    {
      step: 3,
      fragment_id: 'frag.rampart_key.3',
      site_type: 'trace',
      site_name: 'Centre de transmissions',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.rampart_key.03',
        site_type: 'trace',
        title: 'La casemate 12',
        text: 'Une casemate à demi enterrée, couverte de lierre. Un périscope dépasse du toit et tourne, lentement, tout seul. Quelque chose, à l\'intérieur, surveille encore les environs.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Observer d\'abord',
            hint: 'Comprendre ce qui fait tourner le périscope',
            outcomes: [ outcome('watch', 1, 'Le périscope suit le soleil, rien de plus : un vieux moteur solaire. À l\'intérieur, sur une table, une note de service sous une pierre.', delay(20), fragment('frag.rampart_key.3')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Entrer en force',
            hint: 'Rapide, mais la porte est sans doute piégée',
            outcomes: [ outcome('breach', 1, 'La porte était piégée. Une fois les blessés évacués, vos troupes récupèrent le matériel de la casemate et une note de service.', loss(0.1), resources({ plastic: range(300, 500) }), fragment('frag.rampart_key.3')) ],
          },
          leave('Ne pas approcher'),
        ],
      },
    },
    {
      step: 4,
      fragment_id: 'frag.rampart_key.4',
      site_type: 'trace',
      site_name: 'Dépôt souterrain',
      anchor: { distance: range(8, 12) },
      event: {
        id: 'evt.rampart_key.04',
        site_type: 'trace',
        title: 'Le centre de transmissions',
        text: 'Une salle longue, des baies de radios jusqu\'au plafond, des voyants éteints. Au bout, un poste a encore son micro accroché. Des bandes magnétiques s\'empilent dans une caisse, étiquetées à la main, toutes de la même nuit.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Rebrancher un poste',
            hint: 'Une batterie, un peu de patience',
            outcomes: [ outcome('replay', 1, 'Le poste crachote, puis la bande se met à tourner. Les voix sont nettes.', fragment('frag.rampart_key.4')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Démonter les baies',
            hint: 'Le matériel vaut cher, les bandes viendront avec',
            outcomes: [ outcome('strip', 1, 'Vos troupes démontent les baies et chargent les bandes avec. Une seule est encore lisible.', resources({ plastic: range(500) }), fragment('frag.rampart_key.4')) ],
          },
          leave('Laisser les radios se taire'),
        ],
      },
    },
    {
      step: 5,
      fragment_id: 'frag.rampart_key.5',
      site_type: 'trace',
      site_name: 'Chapelle du régiment',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.rampart_key.05',
        site_type: 'trace',
        title: 'Le dépôt inondé',
        text: 'Un escalier de béton descend vers une porte blindée entrouverte. Derrière, l\'eau a tout envahi : un mètre cinquante d\'eau noire, des caisses qui flottent, une odeur de rouille. Au fond, sur une étagère haute, un classeur est resté au sec.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Pomper l\'eau',
            hint: 'Les pompes à main tiennent encore, mais c\'est long',
            outcomes: [ outcome('pump', 1, 'Il faut trois quarts d\'heure pour vider assez d\'eau. Le classeur de l\'étagère contient un inventaire, et une note signée.', delay(45), fragment('frag.rampart_key.5')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Plonger',
            hint: 'Rapide, mais l\'eau est glacée et pleine de débris',
            outcomes: [ outcome('dive', 1, 'L\'eau est glacée et les débris coupent ; il y a des blessés. Dans les caisses du fond, des cellules intactes, et sur l\'étagère, un inventaire.', loss(0.15), resources({ plasma: range(150, 250) }), fragment('frag.rampart_key.5')) ],
          },
          leave('Remonter l\'escalier'),
        ],
      },
    },
    {
      step: 6,
      fragment_id: 'frag.rampart_key.6',
      site_type: 'trace',
      site_name: 'Bunker de commandement',
      anchor: {
        distance: range(12, 16),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.rampart_key.06',
        site_type: 'trace',
        title: 'La chapelle du régiment',
        text: 'Une petite chapelle de parpaings, sans croix ni statue. Les murs sont couverts de noms gravés au couteau, du sol au plafond. Sur l\'autel, un coffret de métal fermé, que personne n\'a osé ouvrir.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Recopier les noms',
            hint: 'Long et silencieux, comme il convient',
            outcomes: [ outcome('names', 1, 'Vos troupes recopient les noms un à un. Au-dessus du premier, gravé plus profondément que le reste, un serment.', fragment('frag.rampart_key.6')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Ouvrir le reliquaire de l\'autel',
            hint: 'Le coffret est peut-être piégé, il est peut-être plein',
            outcomes: [ outcome('casket', 1, 'Le coffret saute à l\'ouverture et blesse ceux qui étaient penchés dessus. Il contenait des cellules. Sur le mur derrière l\'autel, un serment gravé.', loss(0.05), resources({ plasma: range(100, 200) }), fragment('frag.rampart_key.6')) ],
          },
          leave('Sortir sans un bruit'),
        ],
      },
    },
    {
      step: 7,
      fragment_id: 'frag.rampart_key.7',
      event: {
        id: 'evt.rampart_key.07',
        site_type: 'trace',
        title: 'Le bunker scellé',
        text: 'Une porte d\'acier dans le flanc d\'une colline, sans poignée ni serrure visible. Un clavier à côté, sous un capot. Le bunker s\'est fermé lui-même, selon son propre protocole. Devant, des machines de garde attendent, immobiles, couvertes de poussière.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Retrouver le code',
            hint: 'Le code est sans doute écrit quelque part',
            outcomes: [ outcome('code', 1, 'Il faut une heure pour essayer les dates du serment, les numéros d\'ordre, les matricules. La porte s\'ouvre sur le dernier. Sur la table du commandant, des plans roulés.', delay(60), fragment('frag.rampart_key.7')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Faire sauter la porte',
            hint: 'Les machines de garde se réveilleront',
            outcomes: [
              outcome('blast', 1, 'La charge fait trembler la colline ; les machines de garde se secouent et se tournent vers vous.', skirmish({
                guardians: [ guardian(TroopCode.WAR_MACHINE, 12) ],
                on_win: [
                  resources({ plastic: range(500, 800) }),
                  fragment('frag.rampart_key.7'),
                ],
              })),
            ],
          },
          leave('Laisser le bunker dormir'),
        ],
      },
    },
  ],
}
