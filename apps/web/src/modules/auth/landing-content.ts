import { FactionCode } from '@eoneom/api-client'

import { factionArtSrc } from '#faction/art'

/**
 * Copy of the landing page (slice 069). Only what the game does today: every trait and number below comes from the
 * implemented slices (factions 036 / 037 / 039, exploration 049, relics 050, guilds 056, alliances 033, combat 024,
 * terraforming 060, routes 061, world events 053). The setting stays at Act I of the lore bible (051): nothing about
 * who caused the Collapse.
 */

export interface LandingPicture {
  src: string
  /** Empty for a purely decorative picture. */
  alt: string
}

interface LandingFaction {
  code: FactionCode
  name: string
  identity: string
  traits: string[]
  picture: LandingPicture
}

interface LandingCard {
  title: string
  text: string
  picture: LandingPicture
}

export interface LandingPoint {
  title: string
  text: string
}

export const LANDING_HERO = {
  badge: 'Alpha ouverte',
  pitch: 'Rebâtissez une civilisation sur un continent ravagé par la chaleur.',
  setting: 'Des décennies après l\'Effondrement, la chaleur a redessiné la carte : côtes noyées, déserts, forêts devenues rares, mégapoles en ruine. Les survivants se sont regroupés en factions et rebâtissent sur les décombres d\'un monde riche, brûlant et plein de machines. À vous de fonder une ville, de la faire grandir et de comprendre ce que les ruines ont à raconter.',
  note: 'Gratuit, sans e-mail, dans votre navigateur.',
  picture: { src: '/sites/tower.webp', alt: 'Une tour effondrée penchée au-dessus d\'une plaine brûlée.' },
} as const

export const LANDING_FACTIONS_INTRO = 'Votre faction se choisit à l\'inscription et ne change jamais. On n\'attaque pas les siens : les autres factions, elles, sont toujours hostiles.'

export const LANDING_FACTIONS: LandingFaction[] = [
  {
    code: FactionCode.THE_CONFEDERATION,
    name: 'La Confédération',
    identity: 'Héritiers de l\'ordre d\'avant l\'Effondrement, ils rebâtissent ville après ville avec ce que les ruines leur laissent.',
    traits: [
      'Logistique supérieure : +10 % de capacité de transport',
      '+5 % de vitesse pour les mouvements sans troupes de combat',
      'Défenses exclusives : Canon électromagnétique, Leurres holographiques',
    ],
    picture: { src: factionArtSrc(FactionCode.THE_CONFEDERATION), alt: 'Une colonne de véhicules de la Confédération traverse une plaine de poussière.' },
  },
  {
    code: FactionCode.THE_SYMBIOSIS,
    name: 'La Symbiose',
    identity: 'Fusionnés au mycélium qui ronge les ruines, ils ne meurent jamais tout à fait : ils repoussent.',
    traits: [
      'Armées nombreuses : des unités moins chères et plus vite formées, mais plus fragiles',
      '+10 % de champignons, −10 % de plastique',
      'Défenses exclusives : Mur de mycélium, Nuage de spores',
    ],
    picture: { src: factionArtSrc(FactionCode.THE_SYMBIOSIS), alt: 'Des colons de la Symbiose récoltent des champignons géants dans une ruine.' },
  },
  {
    code: FactionCode.THE_BASTION_ORDER,
    name: 'L\'Ordre du Bastion',
    identity: 'Derniers héritiers d\'une armée d\'avant l\'Effondrement, ils ne cèdent jamais un mur.',
    traits: [
      'Troupes lourdes : plus fortes, plus chères et plus lentes',
      '+15 % de vie pour ses troupes quand elles défendent ses villes',
      'Défenses exclusives : Artillerie de position, Barbelés',
    ],
    picture: { src: factionArtSrc(FactionCode.THE_BASTION_ORDER), alt: 'Des chars de l\'Ordre du Bastion derrière un rempart fortifié.' },
  },
]

export const LANDING_ACTIVITIES: LandingCard[] = [
  {
    title: 'Bâtir et rechercher',
    text: 'Agrandissez vos villes bâtiment par bâtiment et faites avancer la recherche : chaque technologie ouvre de nouvelles troupes, défenses et constructions.',
    picture: { src: '/buildings/research_lab.webp', alt: 'Un laboratoire de recherche éclairé au milieu des décombres.' },
  },
  {
    title: 'Produire et commercer',
    text: 'Plastique, champignons, plasma, eau pure et énergie font tourner vos villes, et le terrain où vous vous installez pèse sur votre production. L\'eau pure sert de monnaie à la Bourse de votre faction, et des routes de transport acheminent vos ressources toutes seules.',
    picture: { src: '/buildings/trading_post.webp', alt: 'Un comptoir d\'échange encombré de caisses et de marchands.' },
  },
  {
    title: 'Explorer les ruines',
    text: 'Envoyez des expéditions vers les bunkers, convois et laboratoires du monde d\'avant. Sur place, à vous de choisir : audace, prudence ou retraite. Les fragments rapportés remplissent votre Journal, pièce par pièce.',
    picture: { src: '/sites/bunker.webp', alt: 'La porte rouillée d\'un bunker à moitié enseveli.' },
  },
  {
    title: 'Retrouver les reliques',
    text: 'Certains récits mènent à des reliques, des prototypes aux pouvoirs étranges. Trois exemplaires de chacune par monde, pour les premiers qui les reconstruisent ou les déterrent. Une ville prise peut perdre les siennes.',
    picture: { src: '/relics/mother_compass.webp', alt: 'Une boussole ancienne au boîtier blanc veiné de turquoise.' },
  },
  {
    title: 'S\'étendre et combattre',
    text: 'Installez des avant-postes, transformez-les en nouvelles villes, levez une armée et fortifiez vos murs. Chaque bataille se joue en cinq manches, selon la stratégie choisie avant l\'assaut.',
    picture: { src: '/troops/siege_tank.webp', alt: 'Un char d\'assaut avance dans les décombres d\'une ville en feu.' },
  },
  {
    title: 'Restaurer la terre',
    text: 'La Station de terraformation et les aménagements d\'avant-poste rendent peu à peu sa richesse au sol : des chantiers longs et coûteux, mais définitifs.',
    picture: { src: '/buildings/terraforming_station.webp', alt: 'Une station de terraformation entourée de potagers et de panneaux solaires.' },
  },
]

export const LANDING_TOGETHER = {
  picture: { src: '/guilds/the_symbiosis/merchants.caravan.webp', alt: 'Une immense tortue couverte de champignons porte des marchandises.' },
  points: [
    {
      title: 'Alliances',
      text: 'Fondez ou rejoignez une alliance avec des joueurs de votre faction : un canal de discussion commun, et des renforts à poster dans les villes alliées.',
    },
    {
      title: 'Guildes',
      text: 'Choisissez un métier parmi huit guildes (construction, recherche, commerce, logistique, attaque, défense, fouilles ou espionnage) : un bonus permanent, des exclusivités, et un tableau où les joueurs de votre faction publient des commandes payées en eau pure.',
    },
    {
      title: 'Un monde partagé',
      text: 'Discussion générale, de faction et d\'alliance, lettres, classements, succès, et des événements mondiaux annoncés à tous, comme les hordes de la Liturgie des cendres.',
    },
  ] satisfies LandingPoint[],
} as const

export const LANDING_RHYTHM: LandingPoint[] = [
  {
    title: 'Un monde persistant',
    text: 'Le monde vit en temps réel et continue sans vous : chantiers, recherches, voyages et convois avancent pendant votre absence.',
  },
  {
    title: 'Quelques minutes suffisent',
    text: 'Passez donner vos ordres quelques minutes, quelques fois par jour : constructions et trajets durent de quelques minutes à plusieurs heures.',
  },
  {
    title: 'Vos consignes jouent pour vous',
    text: 'Une expédition sans réponse applique la consigne que vous avez laissée, vos routes partent seules, et les rapports vous attendent à votre retour.',
  },
]

export const LANDING_ALPHA = [
  'Eoneom est en développement actif et ouvert à tous, gratuitement. L\'inscription demande seulement un nom, un mot de passe, le nom de votre première ville et votre faction : aucun e-mail.',
  'Notez bien votre mot de passe : il ne peut pas être récupéré automatiquement.',
  'Le jeu change souvent et des bugs restent possibles. Signalez-les directement en jeu avec le bouton « Signaler un bug ».',
] as const
