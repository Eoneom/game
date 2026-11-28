import { FactionCode } from '#core/faction/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import { Terrain } from '#core/world/value/terrain'
import {
  delay,
  fragment,
  leave,
  loss,
  outcome,
  range,
  relicDig,
  resources,
} from '#content/exploration/build'
import type {
  ChainDefinition,
  FragmentDefinition,
} from '#content/exploration/schema'

/** « Le Cœur de Souche » (slice 051 §6.2): excavation chain, 6 fragments (the last from the dig), Act I, Symbiose flavour. */
export const STRAIN_HEART_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.strain_heart.1',
    arc: 'strain_heart',
    order: 1,
    title: 'Étiquette de bocal : S-9',
    source: 'Étiquette, Programme Humus, An −24',
    text: 'PROGRAMME HUMUS — PARCELLE D\'ESSAI 12. Souche S-9 (mycélium modifié). Capte le carbone, digère le plastique. Ne pas relâcher hors des parcelles. Conserver entre 18 et 24 °C. Ne jamais ouvrir hors de la serre de quarantaine. Lot 412, mis en culture le 3 mai. [Le bocal est fêlé, le couvercle aussi. Au dos de l\'étiquette, quelqu\'un a noté le chemin du retour :] serre de quarantaine, à {distance} lieues {direction}, vers ({x}, {y}).',
  },
  {
    id: 'frag.strain_heart.2',
    arc: 'strain_heart',
    order: 2,
    title: 'Rapport d\'incident, J. Brune',
    source: 'Rapport d\'incident, Programme Humus, An −22',
    text: 'RAPPORT D\'INCIDENT N° 31. Agent concerné : Jonas Brune, technicien de culture. Exposition : contact prolongé avec la souche S-9 (gant déchiré, parcelle 12). Symptômes : filaments blancs sous les ongles, aucune douleur, aucune fièvre. Le technicien affirme dormir mieux qu\'avant. Il dit entendre « le réseau » la nuit, « comme un frigo qui ronronne, mais doux ». Examen psychologique : normal. Décision : repos au dortoir des techniciens, à {distance} lieues {direction}, vers ({x}, {y}), suivi chaque semaine. Commentaire du superviseur : rien d\'alarmant. Il fait chaud, tout le monde dort mal.',
  },
  {
    id: 'frag.strain_heart.3',
    arc: 'strain_heart',
    order: 3,
    title: 'Lettre de Jonas à sa sœur',
    source: 'Lettre de Jonas Brune, An −21',
    relic_hint: 'strain_heart',
    text: 'Chère Lise, ne t\'inquiète pas pour les ongles, ça ne fait pas mal. Ici il fait 44 °C l\'après-midi, les gens restent enfermés, les parcelles sèchent. Sauf la nôtre. La souche pousse mieux quand il fait chaud, c\'est presque drôle. Je t\'écris parce que je pars quelques jours. La nuit, je l\'entends, et pas avec les oreilles. La souche veut s\'étendre. Elle attend qu\'on la laisse en paix. Hier, elle m\'a montré où bat son cœur : une clairière pleine de filaments, à {distance} lieues {direction} du dortoir, vers ({x}, {y}). Je vais voir. Dis à maman que je mange bien. Jonas.',
  },
  {
    id: 'frag.strain_heart.4',
    arc: 'strain_heart',
    order: 4,
    title: 'Relevé de croissance',
    source: 'Relevé de terrain, Programme Humus, An −19',
    text: 'RELEVÉ DE CROISSANCE — SECTEUR NORD. Extension du mycélium hors des parcelles depuis l\'incident : 4 km la première année, 9 km la deuxième, 15 km la troisième. Les années les plus chaudes sont les plus rapides. Les filaments ne poussent pas au hasard : ils convergent tous vers un même point, un ancien lit de rivière, à {distance} lieues {direction} de la clairière, vers ({x}, {y}). Aucune trace du technicien Brune. Recommandation : brûlage préventif du secteur. [Tampon :] Budget refusé. Reporté à l\'an prochain.',
  },
  {
    id: 'frag.strain_heart.5',
    arc: 'strain_heart',
    order: 5,
    title: 'Chant des porteurs',
    source: 'Chant de la Symbiose, gravé sur les pierres d\'un cairn',
    text: 'Quand la terre fut morte et le ciel trop chaud, / nos mères ont porté le cœur dans un bocal de verre. / Elles ont marché le long de la rivière sèche, / là où les filaments disaient d\'aller. / Elles ont creusé sous les Racines-Mères, / et elles ont rendu le cœur à la terre. / Elles ont dit : dors, nous reviendrons quand il le faudra. / Que vienne la pluie. Que vienne la souche. / Que le cœur batte encore sous nos pas. [Sous le dernier vers, une flèche gravée : les Racines-Mères, à {distance} lieues {direction}, vers ({x}, {y}).]',
  },
  {
    id: 'frag.strain_heart.6',
    arc: 'strain_heart',
    order: 6,
    title: 'Étiquette de la capsule mère',
    source: 'Étiquette, Programme Humus, An −30',
    text: 'PROGRAMME HUMUS — CULTURE MÈRE. Souche S-9, lignée d\'origine, ne pas diviser. Capsule scellée sous atmosphère neutre. Conservation : dix ans minimum sans entretien. [Plus bas, à l\'encre bleue, d\'une écriture qui pâlit vers la fin :] « S-9, souche mère. Pour quand les sols seront morts. Si vous lisez ceci, c\'est que le moment est venu, ou que quelqu\'un a eu peur trop tôt. Prenez-en soin. Elle n\'a jamais voulu de mal à personne. Elle mange ce qu\'on laisse derrière nous. » [Sans signature.]',
  },
]

const ALL_BUT_CULTIVATORS = [
  TroopRole.SCOUT,
  TroopRole.FOUNDER,
  TroopRole.CARRIER,
  TroopRole.SALVAGER,
  TroopRole.COMBAT,
]

export const STRAIN_HEART_CHAIN: ChainDefinition = {
  id: 'strain_heart',
  relic: 'strain_heart',
  acquisition: 'excavate',
  title: 'Le Cœur de Souche',
  faction_flavour: FactionCode.THE_SYMBIOSIS,
  steps: [
    {
      step: 1,
      fragment_id: 'frag.strain_heart.1',
      site_type: 'trace',
      site_name: 'Serre de quarantaine',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.FOREST,
          Terrain.MARSH,
        ],
      },
    },
    {
      step: 2,
      fragment_id: 'frag.strain_heart.2',
      site_type: 'trace',
      site_name: 'Dortoir des techniciens',
      anchor: {
        distance: range(8, 12),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.strain_heart.02',
        site_type: 'trace',
        title: 'La serre envahie',
        text: 'Une longue serre aux vitres blanchies. Le mycélium a tout pris : les tables, les tuyaux, les vitres de l\'intérieur. Des filaments pendent du plafond comme des rideaux. Au fond, une armoire de bureau disparaît sous une couche de feutre blanc.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Avancer masqués',
            hint: 'Masques sur le visage, pas un geste brusque',
            outcomes: [ outcome('masks', 1, 'Vos troupes avancent en silence entre les filaments. L\'armoire s\'ouvre sans effort ; un rapport est rangé en haut de la pile.', fragment('frag.strain_heart.2')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Brûler un passage',
            hint: 'Plus rapide, mais les spores n\'aiment pas le feu',
            outcomes: [ outcome('fire', 1, 'Le feu ouvre un chemin et les spores éclatent en nuages. Il y a des malades. Dans l\'armoire roussie, un rapport a survécu, et des réserves de culture à récupérer.', loss(0.1), resources({ mushroom: range(300, 500) }), fragment('frag.strain_heart.2')) ],
          },
          leave('Ne pas entrer dans la serre'),
        ],
      },
    },
    {
      step: 3,
      fragment_id: 'frag.strain_heart.3',
      site_type: 'trace',
      site_name: 'Clairière des filaments',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.FOREST,
          Terrain.MARSH,
        ],
      },
      event: {
        id: 'evt.strain_heart.03',
        site_type: 'trace',
        title: 'Le dortoir des techniciens',
        text: 'Un bâtiment de plain-pied, des chambres de quatre lits. Sur chaque matelas, un tapis de spores dorées, comme une couverture bien tirée. Des casiers métalliques portent encore des noms écrits au marqueur. L\'un d\'eux, « J. BRUNE », est fermé par un cadenas.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Fouiller les casiers',
            hint: 'Un casier après l\'autre, sans remuer les spores',
            outcomes: [ outcome('locker', 1, 'Le cadenas cède à la troisième tentative. Dans le casier : des vêtements propres, la photo de deux enfants, et une lettre jamais postée.', fragment('frag.strain_heart.3')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Arracher les cloisons',
            hint: 'Tout fouiller d\'un coup, au risque de remuer les spores',
            outcomes: [ outcome('walls', 1, 'Les cloisons tombent dans un nuage doré, et quelques-uns des vôtres toussent pendant des heures. Derrière, des réserves oubliées, et une lettre au fond d\'un casier.', loss(0.05), resources({ plastic: range(300, 500) }), fragment('frag.strain_heart.3')) ],
          },
          leave('Laisser dormir le dortoir'),
        ],
      },
    },
    {
      step: 4,
      fragment_id: 'frag.strain_heart.4',
      site_type: 'trace',
      site_name: 'Lit de rivière asséché',
      anchor: { distance: range(8, 12) },
      event: {
        id: 'evt.strain_heart.04',
        site_type: 'trace',
        title: 'La clairière des filaments',
        text: 'Une clairière ronde, tapissée de filaments qui luisent doucement à la tombée du jour. Ils partent tous dans la même direction, comme des racines qui sauraient où aller. Au milieu, un piquet de géomètre, et une sacoche accrochée dessus.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Suivre les filaments',
            hint: 'Prendre le temps de les suivre jusqu\'au bout',
            outcomes: [ outcome('follow', 1, 'Les filaments mènent à un autre piquet, puis à un autre. Dans la sacoche du dernier, un relevé de terrain plié en quatre.', delay(30), fragment('frag.strain_heart.4')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Couper au plus court',
            hint: 'Traverser le tapis, au risque de s\'y prendre les pieds',
            outcomes: [ outcome('cross', 1, 'Le tapis colle aux bottes et entaille la peau. Vos troupes récoltent ce qu\'elles peuvent et détachent la sacoche : un relevé de terrain.', loss(0.1), resources({ mushroom: range(400, 600) }), fragment('frag.strain_heart.4')) ],
          },
          leave('Rester à la lisière'),
        ],
      },
    },
    {
      step: 5,
      fragment_id: 'frag.strain_heart.5',
      site_type: 'dig',
      site_name: 'Racines-Mères',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.FOREST,
          Terrain.MARSH,
        ],
      },
      event: {
        id: 'evt.strain_heart.05',
        site_type: 'trace',
        title: 'La rivière sèche',
        text: 'Un ancien lit de rivière, large et plat, aux galets blanchis. Des veines de champignons courent sous la surface, visibles là où le sol s\'est fendu. Sur la berge, des pierres empilées forment un cairn, et quelqu\'un a gravé des mots sur chacune.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Sonder les berges',
            hint: 'Relever chaque pierre, sans rien déplacer',
            outcomes: [ outcome('cairn', 1, 'Vos troupes relèvent les mots gravés sur chaque pierre du cairn. Mis bout à bout, ils forment un chant.', fragment('frag.strain_heart.5')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Creuser au centre',
            hint: 'Les veines sont riches, le lit est fragile',
            outcomes: [ outcome('dig', 1, 'Le lit s\'effondre sous les pioches et il y a des blessés. Les veines de champignons sont riches, et le cairn, renversé, montre un chant gravé sur ses pierres.', loss(0.1), resources({ mushroom: range(500, 700) }), fragment('frag.strain_heart.5')) ],
          },
          leave('Ne pas toucher au cairn'),
        ],
      },
    },
    {
      step: 6,
      fragment_id: 'frag.strain_heart.6',
    },
  ],
  dig_event: {
    id: 'evt.strain_heart.06',
    site_type: 'dig',
    title: 'Les Racines-Mères',
    text: 'Trois arbres énormes ont poussé l\'un dans l\'autre, leurs racines nouées en une seule masse. Entre deux racines, à hauteur de genou, du verre brille : une capsule, prise dans le bois comme une pierre dans une bague. Quand on pose la main dessus, elle est tiède.',
    weight: 1,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Dégager les racines une à une',
        hint: 'Une heure de travail ; la souche épargne vos cultivateurs',
        outcomes: [ outcome('gently', 1, 'Vos troupes dégagent les racines une à une, sans les couper. Les cultivateurs n\'ont pas une égratignure. La capsule vient d\'un coup, comme si on la donnait.', delay(60), loss(0.05, ALL_BUT_CULTIVATORS), fragment('frag.strain_heart.6'), relicDig('strain_heart')) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Trancher les racines',
        hint: 'Rapide, mais les racines ne se laissent pas faire',
        outcomes: [ outcome('cut', 1, 'Les racines se resserrent à chaque coup de hache, et des hommes restent pris. La capsule finit par tomber dans la mousse.', loss(0.2), fragment('frag.strain_heart.6'), relicDig('strain_heart')) ],
      },
      leave('Laisser les racines tranquilles'),
    ],
  },
}
