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

/** « La Boussole-Mère » (slice 051 §6.1): rebuild chain, 6 fragments, Act I, Confédération flavour. */
export const MOTHER_COMPASS_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.mother_compass.1',
    arc: 'mother_compass',
    order: 1,
    title: 'Bordereau n° 44-71',
    source: 'Bordereau de livraison Ostrel, An −3',
    text: 'OSTREL LOGISTIQUE — BORDEREAU N° 44-71. Expéditeur : Campus Ostrel-6, quai 2. Destinataire : Coopérative d\'Orée, dépôt de la Crête, à l\'attention de Mme T. Orée. Contenu : 1 (un) instrument de navigation vivant, prototype, coque en polymère vivant. Conditionnement : caisse isotherme. Ne pas exposer au froid. Ne pas laisser dans le noir plus de 72 h. Retour non prévu. Signature du transporteur : illisible. [Tampon : LIVRÉ.] Au dos, au crayon, d\'une écriture pressée : « Le chauffeur a laissé la caisse au dernier relais du convoi et il est reparti sans rien dire. Le relais est à {distance} lieues {direction}, vers ({x}, {y}). »',
  },
  {
    id: 'frag.mother_compass.2',
    arc: 'mother_compass',
    order: 2,
    title: 'Carnet de route, T. Orée',
    source: 'Carnet de route de Técla Orée, An −1',
    text: 'Jour 9. Les satellites ne répondent plus depuis lundi. Les écrans des camions affichent une flèche qui tourne sur elle-même, alors on les a éteints. Nous avons quarante-deux véhicules, neuf cents personnes, et l\'orage de plasma à l\'ouest qui avance plus vite que nous. J\'ai sorti l\'instrument de sa caisse. Je l\'ai posé sur le tableau de bord du camion de tête et j\'ai suivi l\'aiguille. Elle ne montre pas le nord. Elle montre où passer. Ce soir, nous sommes tous de l\'autre côté. Je n\'explique pas, je note. Demain, nous gagnons le relais radio de la Crête, à {distance} lieues {direction}, vers ({x}, {y}), pour appeler les autres convois.',
  },
  {
    id: 'frag.mother_compass.3',
    arc: 'mother_compass',
    order: 3,
    title: 'Fréquence 88,2',
    source: 'Transcription radio, relais de la Crête, An −1',
    text: '[Canal 88,2, 2 h 14.] — Convoi Orée à tous les convois. Si vous m\'entendez, ne suivez plus les routes. Elles sont coupées ou elles brûlent. — Ici convoi Sablière, on vous reçoit mal. Comment vous passez, vous ? — On suit l\'instrument. — Quel instrument ? — Une boussole. Elle ne montre pas le nord. Elle montre toujours le même endroit, sous la terre, et le chemin pour y aller sans traverser le feu. — Quel endroit ? — Je ne sais pas. L\'atelier qui l\'a fabriquée, peut-être. L\'atelier des polymères, à {distance} lieues {direction} d\'ici, vers ({x}, {y}). — Orée, vous coupez. — [Fin de la transmission.]',
  },
  {
    id: 'frag.mother_compass.4',
    arc: 'mother_compass',
    order: 4,
    title: 'Protocole de culture du polymère vivant',
    source: 'Notice technique Ostrel, An −5',
    text: 'POLYMÈRE VIVANT — PROTOCOLE DE CULTURE (extrait). 1. Placer la matrice dans la cuve à 31 °C. 2. Nourrir toutes les six heures avec la solution fournie. Ne pas interrompre. 3. La coque atteint sa forme définitive en six semaines. Un léger mouvement de surface est normal. 4. La coque seule ne fait rien. Elle a besoin d\'un cœur : un composant de guidage à insérer avant la fin de la quatrième semaine (voir notice N-4). 5. En cas de rejet, recommencer. [Dans la marge, au stylo :] « Stock N-4 au fond du puits technique d\'Ostrel-6, à {distance} lieues {direction}, vers ({x}, {y}). Le niveau du bas est inondé depuis l\'été dernier. »',
  },
  {
    id: 'frag.mother_compass.5',
    arc: 'mother_compass',
    order: 5,
    title: 'Puce de guidage N-4',
    source: 'Étiquette et note de T. Orée, An −1',
    relic_hint: 'mother_compass',
    text: '[Étiquette métallique, rongée par l\'eau :] OSTREL LOGISTIQUE — MODULE DE GUIDAGE N-4 — DÉTECTION DES SIGNATURES ACTIVES — NE PAS RETIRER DU RACK. [Sur un papier plié autour de l\'étiquette, de la main de Técla Orée :] « Je comprends enfin. La puce ne cherche pas un cap. Elle cherche ce qui fonctionne encore. L\'aiguille sent le métal mort à travers la terre, et plus fort encore le métal qui tourne. C\'est comme ça qu\'elle nous a fait passer : elle évitait les machines en feu. J\'ai mis mes plans à l\'abri dans les archives de la Coopérative, à {distance} lieues {direction}, vers ({x}, {y}). Si je ne reviens pas, qu\'on la refasse. »',
  },
  {
    id: 'frag.mother_compass.6',
    arc: 'mother_compass',
    order: 6,
    title: 'Schéma complet de la Boussole-Mère',
    source: 'Plans de T. Orée, Coopérative d\'Orée, An 0',
    text: 'Planche 1 : la coque, en polymère vivant, six semaines de culture. Planche 2 : la puce N-4, sertie au centre, et l\'aiguille posée dessus comme un cheveu sur l\'eau. Planche 3 : les réglages, cotés au millimètre. Planche 4 : la liste des pièces, avec pour chacune l\'endroit où l\'on peut encore la trouver dans les ruines. Tout y est. En bas de la dernière planche, Técla Orée a écrit, plus gros que le reste : « Elle ne pointe pas le nord ; elle pointe les machines qui tournent encore. Ne l\'oubliez jamais quand vous la suivez. »',
  },
]

export const MOTHER_COMPASS_CHAIN: ChainDefinition = {
  id: 'mother_compass',
  relic: 'mother_compass',
  acquisition: 'rebuild',
  title: 'La Boussole-Mère',
  faction_flavour: FactionCode.THE_CONFEDERATION,
  steps: [
    {
      step: 1,
      fragment_id: 'frag.mother_compass.1',
      site_type: 'trace',
      site_name: 'Dernier relais du convoi',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
          Terrain.FOREST,
          Terrain.MARSH,
        ],
      },
    },
    {
      step: 2,
      fragment_id: 'frag.mother_compass.2',
      site_type: 'trace',
      site_name: 'Relais radio de la Crête',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.mother_compass.02',
        site_type: 'trace',
        title: 'Le dernier relais',
        text: 'Une station-service à moitié ensevelie sous le sable. Un camion de livraison attend devant les pompes, portes ouvertes, cabine intacte. Sur le pare-brise, un autocollant de la Coopérative d\'Orée. Sous le siège passager, le coffre de bord est toujours fermé à clé.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Fouiller la cabine',
            hint: 'Lent, mais rien ne peut mal tourner',
            outcomes: [ outcome('glovebox', 1, 'Dans la boîte à gants, sous des cartes routières, un carnet à couverture de toile.', fragment('frag.mother_compass.2')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Forcer le coffre de bord',
            hint: 'Le verrou est peut-être piégé, le coffre peut-être plein',
            outcomes: [ outcome('safe', 1, 'Le coffre cède dans une gerbe d\'étincelles qui brûle plusieurs des vôtres. Dedans, des pièces de rechange et un carnet de route.', loss(0.1), resources({ plastic: range(300, 500) }), fragment('frag.mother_compass.2')) ],
          },
          leave('Laisser le camion où il est'),
        ],
      },
    },
    {
      step: 3,
      fragment_id: 'frag.mother_compass.3',
      site_type: 'trace',
      site_name: 'Atelier des polymères',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.mother_compass.03',
        site_type: 'trace',
        title: 'Le mât dans le vent',
        text: 'Un mât radio rouillé se dresse sur la crête, haubans claquant dans le vent. Au pied, une cabane de tôle : un poste d\'écoute, un cahier de fréquences moisi. En haut du mât, l\'émetteur clignote encore, une lueur verte toutes les dix secondes.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Recopier les fréquences',
            hint: 'Le cahier tombe en morceaux, il faudra du temps',
            outcomes: [ outcome('notebook', 1, 'Vos troupes déchiffrent le cahier page après page. Une transcription revient plusieurs fois, recopiée à la main par quelqu\'un qui voulait la garder.', delay(30), fragment('frag.mother_compass.3')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Grimper jusqu\'à l\'émetteur',
            hint: 'La mémoire de l\'émetteur est intacte, le mât un peu moins',
            outcomes: [ outcome('climb', 1, 'Un barreau casse sous un pied et il y a des blessés. Dans la mémoire de l\'émetteur, la dernière transmission est intacte, et sa batterie tient encore la charge.', loss(0.05), resources({ plasma: range(100, 200) }), fragment('frag.mother_compass.3')) ],
          },
          leave('Redescendre de la crête'),
        ],
      },
    },
    {
      step: 4,
      fragment_id: 'frag.mother_compass.4',
      site_type: 'trace',
      site_name: 'Puits technique d\'Ostrel-6',
      anchor: {
        distance: range(12, 16),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.mother_compass.04',
        site_type: 'trace',
        title: 'Les cuves',
        text: 'Un hangar blanc aux vitres opaques. À l\'intérieur, une rangée de cuves pleines d\'un liquide trouble où flottent des coques claires, veinées de vert. L\'une d\'elles bouge, lentement, quand on approche. Au fond, une machine de surveillance pivote vers l\'entrée.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Prélever un échantillon',
            hint: 'Longer le mur, rester loin de la machine',
            outcomes: [ outcome('sample', 1, 'Vos troupes glissent un échantillon dans un bidon et repartent le long du mur. Sur l\'établi, elles emportent une notice plastifiée.', fragment('frag.mother_compass.4')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Vider les cuves',
            hint: 'La machine défend le hangar, mais le polymère vaut cher',
            outcomes: [
              outcome('vats', 1, 'Vos troupes ouvrent les vannes ; la machine de surveillance s\'avance, et deux autres sortent de l\'ombre.', skirmish({
                guardians: [ guardian(TroopCode.WAR_MACHINE, 6) ],
                on_win: [
                  resources({ plastic: range(500, 800) }),
                  fragment('frag.mother_compass.4'),
                ],
              })),
            ],
          },
          leave('Ne pas déranger les cuves'),
        ],
      },
    },
    {
      step: 5,
      fragment_id: 'frag.mother_compass.5',
      site_type: 'trace',
      site_name: 'Archives de la Coopérative d\'Orée',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.mother_compass.05',
        site_type: 'trace',
        title: 'Le puits inondé',
        text: 'Une trappe carrée s\'ouvre sur un puits de service. Trente mètres plus bas, l\'eau noire renvoie la lumière des lampes. Un treuil électrique tient encore au bord, rouillé mais complet. Les racks du niveau inférieur dépassent de l\'eau comme des pierres tombales.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Descendre au treuil',
            hint: 'Le treuil est lent, mais il tient',
            outcomes: [ outcome('winch', 1, 'Il faut près d\'une heure pour remettre le treuil en marche. En bas, dans un rack à moitié immergé, une puce attend dans son logement, enveloppée dans un papier.', delay(45), fragment('frag.mother_compass.5')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Descendre en rappel',
            hint: 'Plus rapide, mais l\'eau est froide et les parois glissent',
            outcomes: [ outcome('rope', 1, 'La corde frotte, des hommes tombent dans l\'eau glacée. Ceux qui atteignent les racks rapportent des cellules de secours et une puce enveloppée dans un papier.', loss(0.15), resources({ plasma: range(150, 250) }), fragment('frag.mother_compass.5')) ],
          },
          leave('Refermer la trappe'),
        ],
      },
    },
    {
      step: 6,
      fragment_id: 'frag.mother_compass.6',
      event: {
        id: 'evt.mother_compass.06',
        site_type: 'trace',
        title: 'Les armoires d\'Orée',
        text: 'Un entrepôt bas, au toit de tôle crevé. Des armoires métalliques numérotées s\'alignent sous des bâches. Sur la porte, quelqu\'un a peint le sigle de la Coopérative et, dessous, une boussole dont l\'aiguille pointe vers le sol.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Déchiffrer les plans',
            hint: 'Trier sur place, ne garder que l\'essentiel',
            outcomes: [ outcome('drawer', 1, 'Il faut ouvrir trente tiroirs avant de trouver la bonne pochette : quatre planches roulées serré, et une note.', fragment('frag.mother_compass.6')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Emporter les armoires',
            hint: 'Tout charger, trier plus tard',
            outcomes: [ outcome('cabinets', 1, 'Vos troupes chargent les armoires entières. Leur métal vaut quelque chose, et dans la troisième, les plans attendent, roulés serré.', resources({ plastic: range(400) }), fragment('frag.mother_compass.6')) ],
          },
          leave('Laisser les archives en paix'),
        ],
      },
    },
  ],
}
