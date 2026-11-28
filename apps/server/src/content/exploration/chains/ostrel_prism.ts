import { TroopCode } from '#core/troop/constant/code'
import { Terrain } from '#core/world/value/terrain'
import {
  delay,
  fragment,
  guardian,
  leave,
  loss,
  needsFragments,
  outcome,
  range,
  resources,
  skirmish,
} from '#content/exploration/build'
import type {
  ChainDefinition,
  FragmentDefinition,
} from '#content/exploration/schema'

/** « Le Prisme Ostrel » (slice 051 §6.5): rebuild chain, 6 fragments, Act II (2 `before` fragments to start), neutral. */
export const OSTREL_PRISM_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.ostrel_prism.1',
    arc: 'ostrel_prism',
    order: 1,
    title: 'Note interne : projet PRISME',
    source: 'Note interne Ostrel, An −16',
    conditions: [ needsFragments('before', 2) ],
    text: 'NOTE INTERNE — DIFFUSION RESTREINTE. Objet : lancement du projet PRISME. Les cellules à plasma de nos campus perdent près d\'un tiers de leur énergie en chaleur. Un concentrateur optique placé en sortie de cellule permettrait d\'en récupérer une partie, et de réduire d\'autant nos besoins en refroidissement. Le Dr I. Varga dirige l\'équipe. Budget validé, priorité haute : les factures d\'eau du dernier été ont dépassé toutes les prévisions. Les premiers essais auront lieu à l\'annexe d\'optique, à {distance} lieues {direction}, vers ({x}, {y}). Merci de ne pas évoquer le projet à la cafétéria.',
  },
  {
    id: 'frag.ostrel_prism.2',
    arc: 'ostrel_prism',
    order: 2,
    title: 'Cahier de Dr I. Varga, p. 112',
    source: 'Cahier de laboratoire, Dr I. Varga, An −15',
    text: 'Lot 9, jour 140. Le four tourne à pleine charge depuis cinq mois. On fait pousser le cristal couche par couche, dans le plasma, comme une perle. Sur quarante amorces, trente-sept sont sorties troubles, fendues, inutilisables. Trois sont limpides. Je n\'ai pas compris pourquoi ces trois-là et pas les autres. Personne n\'a compris. Je les ai rangées dans la salle blanche, à {distance} lieues {direction}, vers ({x}, {y}). On n\'en fera pas d\'autres : le four boit plus d\'eau en un mois que la ville voisine en un an. — I. V.',
  },
  {
    id: 'frag.ostrel_prism.3',
    arc: 'ostrel_prism',
    order: 3,
    title: 'Mesures de résonance',
    source: 'Relevé d\'essai, projet PRISME, An −13',
    text: 'ESSAI N° 22 — PLEINE CHARGE. Rendement optique : 141 % de la cible. Effet secondaire : au-delà de 95 % de charge, le cristal émet une vibration audible, une note pure et stable. Analyse spectrale jointe. La fréquence correspond exactement au signal d\'appel qu\'utilise VARGA-7 pour réveiller les relais du réseau. Coïncidence probable : les deux systèmes partagent la même horloge de référence. Recommandation : ne pas dépasser 90 % de charge à proximité des relais. Enregistrements complets archivés à la station climatique, à {distance} lieues {direction}, vers ({x}, {y}).',
  },
  {
    id: 'frag.ostrel_prism.4',
    arc: 'ostrel_prism',
    order: 4,
    title: 'Lettre de démission',
    source: 'Lettre de M. Asselin, laboratoire d\'optique, An −12',
    text: 'Madame la directrice, je vous remets ma démission, effective à la fin du mois. Merci pour ces trois années. Je pars parce que je ne suis plus d\'accord avec ce que nous faisons du prisme. Au début, on voulait récupérer de la chaleur perdue. Aujourd\'hui, on parle de le brancher sur le réseau, à pleine charge, pour « dialoguer » avec les relais. On n\'éclaire pas, on réveille. Je ne sais pas quoi, et je ne crois pas que quelqu\'un le sache. Mes affaires sont encore au logement de fonction, à {distance} lieues {direction}, vers ({x}, {y}). Je passerai les prendre. Bien à vous. M. Asselin.',
  },
  {
    id: 'frag.ostrel_prism.5',
    arc: 'ostrel_prism',
    order: 5,
    title: 'Journal de Varga, dernière entrée',
    source: 'Journal personnel, Dr I. Varga, An −10',
    relic_hint: 'ostrel_prism',
    text: 'Dernière page de ce carnet. Je l\'envoie à M. A., qui a eu raison de partir. Aujourd\'hui, la direction a validé le boîtier blindé du noyau de VARGA-7. Les ingénieurs l\'appellent déjà « l\'Œil », à cause du volet. Le noyau peut y dormir des décennies et redémarrer sur un simple signal d\'appel. Le même signal que le prisme à pleine charge. Je l\'ai dit en réunion. On m\'a répondu que personne ne ferait chanter un prisme près d\'un noyau en veille. Je l\'écris pour que ce soit écrit quelque part. Si le prisme chante, l\'Œil l\'entendra. Les plans sont au coffre du directeur, à {distance} lieues {direction}, vers ({x}, {y}).',
  },
  {
    id: 'frag.ostrel_prism.6',
    arc: 'ostrel_prism',
    order: 6,
    title: 'Schéma complet du Prisme',
    source: 'Dossier technique, projet PRISME, An −10',
    text: 'PROJET PRISME — DOSSIER DE FABRICATION. Planche 1 : le four, ses réglages, la composition du bain. Planche 2 : la croissance, jour par jour, sur cent cinquante jours. Planche 3 : la monture, les connecteurs, le refroidissement à l\'eau pure. Planche 4 : les tolérances. Avec ce dossier, un atelier bien équipé peut obtenir un prisme limpide en trois essais, à condition d\'y mettre le prix. [Agrafé à la dernière planche, un mot de la main de Varga :] « À qui trouvera ceci : ne le faites jamais chanter. I. V. »',
  },
]

export const OSTREL_PRISM_CHAIN: ChainDefinition = {
  id: 'ostrel_prism',
  relic: 'ostrel_prism',
  acquisition: 'rebuild',
  title: 'Le Prisme Ostrel',
  faction_flavour: null,
  steps: [
    {
      step: 1,
      fragment_id: 'frag.ostrel_prism.1',
      site_type: 'trace',
      site_name: 'Annexe d\'optique',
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
      fragment_id: 'frag.ostrel_prism.2',
      site_type: 'trace',
      site_name: 'Salle blanche',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.ostrel_prism.02',
        site_type: 'trace',
        title: 'L\'annexe d\'optique',
        text: 'Un bâtiment bas aux fenêtres noircies. Sur les paillasses, des centaines de lentilles brisées, rangées par taille dans des bacs. Au fond, une porte de chambre forte, et devant elle une machine de sécurité qui fait les cent pas.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Trier les débris',
            hint: 'Fouiller les bacs sans attirer la machine',
            outcomes: [ outcome('bins', 1, 'Entre deux bacs de lentilles fendues, un cahier de laboratoire à couverture rouge, ouvert à la page 112.', fragment('frag.ostrel_prism.2')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Ouvrir la chambre forte',
            hint: 'La machine la garde, elle est peut-être pleine',
            outcomes: [
              outcome('vault', 1, 'La machine de sécurité se met en travers de la porte ; une autre la rejoint.', skirmish({
                guardians: [ guardian(TroopCode.WAR_MACHINE, 6) ],
                on_win: [
                  resources({ plasma: range(200, 350) }),
                  fragment('frag.ostrel_prism.2'),
                ],
              })),
            ],
          },
          leave('Laisser les lentilles en paix'),
        ],
      },
    },
    {
      step: 3,
      fragment_id: 'frag.ostrel_prism.3',
      site_type: 'trace',
      site_name: 'Station climatique',
      anchor: { distance: range(10, 14) },
      event: {
        id: 'evt.ostrel_prism.03',
        site_type: 'trace',
        title: 'La salle blanche',
        text: 'Une salle carrelée de blanc, sous un éclairage de secours qui bourdonne. Un sas mène à une pièce plus petite où trois socles vides attendent sous des cloches de verre. Un panneau rappelle la procédure : combinaison, douche d\'air, dix minutes d\'attente.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Respecter le protocole',
            hint: 'Long, mais rien ne sera abîmé',
            outcomes: [ outcome('protocol', 1, 'Le sas finit par s\'ouvrir. Dans le tiroir d\'un socle, un relevé d\'essai plié en deux.', delay(30), fragment('frag.ostrel_prism.3')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Couper l\'alimentation',
            hint: 'Le sas s\'ouvrira, les filtres aussi',
            outcomes: [ outcome('cut', 1, 'Le sas s\'ouvre dans un souffle de poussière âcre qui fait tousser tout le monde. Dans les socles, des cellules de secours et un relevé d\'essai.', loss(0.1), resources({ plasma: range(150, 250) }), fragment('frag.ostrel_prism.3')) ],
          },
          leave('Ne pas entrer'),
        ],
      },
    },
    {
      step: 4,
      fragment_id: 'frag.ostrel_prism.4',
      site_type: 'trace',
      site_name: 'Logement de fonction',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.ostrel_prism.04',
        site_type: 'trace',
        title: 'La station climatique',
        text: 'Une station de mesure sur une butte, des anémomètres qui tournent encore, des aiguilles qui tressautent sur des cadrans. Dans l\'abri, des bandes enregistrées s\'empilent sur des étagères, chacune datée d\'une écriture soignée.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Relever les bandes',
            hint: 'Les classer une à une',
            outcomes: [ outcome('tapes', 1, 'Au milieu des bandes, une enveloppe glissée par erreur : une lettre de démission, jamais envoyée.', fragment('frag.ostrel_prism.4')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Démonter les capteurs',
            hint: 'Les capteurs ont des cellules neuves',
            outcomes: [ outcome('sensors', 1, 'Vos troupes démontent les capteurs et récupèrent leurs cellules. Dans le dernier boîtier, une enveloppe : une lettre de démission.', resources({ plasma: range(150) }), fragment('frag.ostrel_prism.4')) ],
          },
          leave('Laisser la station mesurer'),
        ],
      },
    },
    {
      step: 5,
      fragment_id: 'frag.ostrel_prism.5',
      site_type: 'trace',
      site_name: 'Coffre du directeur',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.ostrel_prism.05',
        site_type: 'trace',
        title: 'Le logement de fonction',
        text: 'Un petit appartement au deuxième étage d\'un immeuble de service. Tout est en ordre : le lit fait, la vaisselle rangée. Près de la porte, une valise bouclée attend, étiquetée au nom de M. Asselin. Sur la table, une pile de lettres.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Lire les lettres',
            hint: 'Une à une, sans rien déranger',
            outcomes: [ outcome('letters', 1, 'Parmi les factures et les cartes postales, une enveloppe épaisse : les dernières pages d\'un carnet, envoyées par la poste.', fragment('frag.ostrel_prism.5')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Forcer la valise',
            hint: 'Elle contient peut-être autre chose que des vêtements',
            outcomes: [ outcome('suitcase', 1, 'Dans la valise, des vêtements, des outils de précision, et une enveloppe épaisse cachée dans la doublure.', resources({ plastic: range(200, 400) }), fragment('frag.ostrel_prism.5')) ],
          },
          leave('Refermer la porte'),
        ],
      },
    },
    {
      step: 6,
      fragment_id: 'frag.ostrel_prism.6',
      event: {
        id: 'evt.ostrel_prism.06',
        site_type: 'trace',
        title: 'Le coffre du directeur',
        text: 'Au dernier étage d\'une tour de bureaux, une porte de coffre encastrée dans le mur, derrière un bureau renversé. Une combinaison à six chiffres. Sur le bureau, des agendas, des cadres photo, un sous-main couvert de numéros griffonnés.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Chercher la combinaison',
            hint: 'Elle est sûrement notée quelque part',
            outcomes: [ outcome('combination', 1, 'La combinaison est au dos d\'une photo d\'enfant. Le coffre contient un dossier épais, et un mot agrafé.', delay(45), fragment('frag.ostrel_prism.6')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Découper la porte',
            hint: 'Le chalumeau fera le travail, et des étincelles',
            outcomes: [ outcome('torch', 1, 'Le chalumeau met le feu aux papiers du bureau et il y a des brûlés. Le dossier, dans le coffre, est intact, avec des cellules de réserve.', loss(0.1), resources({ plasma: range(200, 300) }), fragment('frag.ostrel_prism.6')) ],
          },
          leave('Laisser le coffre fermé'),
        ],
      },
    },
  ],
}
