import { BuildingCode } from '@eoneom/api-client'
import { BuildingFamily } from '#building/family'

interface BuildingTranslation {
  name: string
  description: string
  effect: string
}


export const BuildingTranslations: Record<BuildingCode, BuildingTranslation> = {
  [BuildingCode.MUSHROOM_FARM]: {
    name: 'Ferme à champignons',
    description: 'La nourriture la plus facile à cultiver en grande quantité en ces temps sombres',
    effect: 'Consomme de l\'énergie. Produit des champignons'
  },
  [BuildingCode.MUSHROOM_WAREHOUSE]: {
    name: 'Entrepôt de champignon',
    description: 'Il faut bien un endroit où stocker tout ces champignons sans quoi ils vont pourrir',
    effect: 'Stocke des champignons'
  },
  [BuildingCode.RECYCLING_PLANT]: {
    name: 'Centre de recyclage',
    description: 'On trouve du plastique partout et c\'est devenu la matière la plus courante. Profitons-en pour le recycler.',
    effect: 'Consomme de l\'énergie. Produit du plastique'
  },
  [BuildingCode.PLASTIC_WAREHOUSE]: {
    name: 'Entrepôt de plastique',
    description: 'Le plastique trié et raffiné doit être séparé du reste, et stocké dans ces entrepôts.',
    effect: 'Stocke du plastique'
  },
  [BuildingCode.RESEARCH_LAB]: {
    name: 'Laboratoire de recherche',
    description: 'Toute sorte d\'expériences sont menées dans ce laboratoire pour améliorer la vie de la colonie, ou en tout cas son expansion.',
    effect: 'Consomme de l\'énergie. Débloque les technologies et réduit le temps de recherche de 10% par niveau'
  },
  [BuildingCode.CLONING_FACTORY]: {
    name: 'Usine de clonage',
    description: 'La reproduction sexuée est trop complexe et trop longue ce qui rendrait les humains vulnérables. La solution la plus pratique reste le clonage.',
    effect: 'Consomme de l\'énergie. Débloque les troupes et réduit le temps de recrutement de 10% par niveau'
  },
  [BuildingCode.SOLAR_PANEL]: {
    name: 'Panneau solaire',
    description: 'Dans un monde où les ressources fossiles se sont épuisées, le soleil reste la source d\'énergie la plus fiable pour alimenter la colonie.',
    effect: 'Produit de l\'énergie'
  },
  [BuildingCode.CENTRAL_INDUCTOR]: {
    name: 'Inducteur central',
    description: 'Un cœur électromagnétique colossal qui force la matière à se dissocier en plasma. Instable, vorace en énergie, et trop dangereux pour être stocké dans un entrepôt ordinaire.',
    effect: 'Consomme beaucoup d\'énergie. Produit du plasma. Stockage illimité'
  },
  [BuildingCode.COMMAND_CENTER]: {
    name: 'Centre de commandement',
    description: 'Cartes, radios et coursiers : coordonner des colonnes dispersées sur des terres hostiles demande un état-major et un lieu où il peut travailler.',
    effect: 'Consomme de l\'énergie. Chaque niveau ajoute un mouvement simultané à tout l\'empire. Dès le niveau 1, débloque une file de recrutement dans la ville'
  },
  [BuildingCode.UNDERGROUND_SHELTER]: {
    name: 'Abri souterrain',
    description: 'Sous les ruines, des caves scellées où l\'on enterre une part des réserves avant que les pillards ne franchissent les murs.',
    effect: 'Protège une quantité fixe de plastique, de champignons, de plasma et d\'eau pure contre le pillage'
  },
  [BuildingCode.CITY_WALL]: {
    name: 'Enceinte',
    description: 'Fossés, talus et murs de ferraille soudée : une ville qui veut durer commence par tracer sa limite.',
    effect: 'Chaque niveau donne 20 points de défense et réduit le temps de fortification de 10%. Hors des 100 niveaux de bâtiments de la ville'
  },
  [BuildingCode.WATER_PURIFIER]: {
    name: 'Purificateur d\'eau',
    description: 'Filtres de charbon, membranes récupérées et bouilloires solaires : l\'eau pure est devenue rare, et ce qui est rare devient monnaie.',
    effect: 'Consomme de l\'énergie. Produit de l\'eau pure, la monnaie de la bourse de faction. Stockage illimité'
  },
  [BuildingCode.TRADING_POST]: {
    name: 'Comptoir d\'échange',
    description: 'Un guichet blindé, des registres et des coursiers : de quoi traiter avec les autres colonies de la faction sans quitter ses murs.',
    effect: 'Donne accès à la bourse de faction. Chaque niveau permet un ordre ouvert de plus dans la ville'
  },
  [BuildingCode.RELIQUARY]: {
    name: 'Reliquaire',
    description: 'Une chambre forte creusée sous la ville, des établis de laboratoire et des fentes de lumière : on y garde, on y étudie et on y reconstitue ce que les ruines ont laissé de plus étrange.',
    effect: 'Protège les reliques de la ville contre le vol (8 % par niveau). Niveau 2 : étudier leurs pouvoirs inconnus. Niveau 3 : reconstituer une relique. Niveau 5 : éveiller une relique en sommeil. Niveau maximum 5'
  },
  // Slice 060.
  [BuildingCode.TERRAFORMING_STATION]: {
    name: 'Station de terraformation',
    description: 'Des pompes, des tarières, des serres de semis et des cartes du sous-sol épinglées aux murs : de quoi rendre peu à peu la terre de la ville à nouveau vivable.',
    effect: 'Lance des chantiers qui relèvent pour toujours les coefficients de la case de la ville (plastique, champignon, eau, solaire), jusqu’à ×3,5. Petit chantier au niveau 1, Chantier au niveau 4, Grand chantier au niveau 8 ; les niveaux 9 et 10 raccourcissent les chantiers de 5 % chacun. Fixe aussi la taille des aménagements envoyés aux avant-postes. Niveau maximum 10',
  },
  // Guild exclusives (slice 056): neutral names; catalogues show the viewer's faction name from `guild`.
  [BuildingCode.BUILDERS_WORKSHOP]: {
    name: 'Atelier d’architecture',
    description: 'Des tables à dessin, des maquettes et une règle affichée au mur.',
    effect: 'Surélévation : un bâtiment par niveau et par ville monte d’un niveau au-dessus de son maximum, pour 3 × le coût du dernier niveau. Niveau maximum 5',
  },
  [BuildingCode.SCHOLARS_LIBRARY]: {
    name: 'Bibliothèque',
    description: 'Rayonnages, lampes basses et un registre où chaque emprunt est daté.',
    effect: '+4 % de vitesse de recherche par niveau pour les recherches lancées depuis la ville ; le niveau 5 ouvre le Transfert de savoir. Niveau maximum 10',
  },
  [BuildingCode.MERCHANTS_HOUSE]: {
    name: 'Maison de négoce',
    description: 'Une balance, un comptoir et un livre de cours tenu à jour.',
    effect: 'Convertit plastique, champignon et plasma entre eux à (60 + 3 × niveau) % de leur valeur, jusqu’à 20 000 unités par niveau et par jour. Niveau maximum 10',
  },
  [BuildingCode.HAULERS_RELAY]: {
    name: 'Relais routier',
    description: 'Un abri, une citerne et le tableau des routes praticables.',
    effect: 'Les mouvements qui partent de la ville ou y arrivent vont 5 % plus vite par niveau ; au niveau 3, tracer une route une fois par semaine. Niveau maximum 5',
  },
  [BuildingCode.ARMY_BARRACKS]: {
    name: 'Caserne d’élite',
    description: 'Des dortoirs propres, un terrain d’exercice et des instructeurs exigeants.',
    effect: '−3 % sur le temps de recrutement de toutes les unités de la ville par niveau. Niveau maximum 10',
  },
  [BuildingCode.WARDENS_REPAIR]: {
    name: 'Atelier de réparation',
    description: 'Pièces de rechange classées par calibre et soudeurs de garde.',
    effect: 'Après chaque défense de la ville, remet sur pied (5 × niveau) % des défenses détruites. Niveau maximum 10',
  },
  [BuildingCode.DIGGERS_MAPPER]: {
    name: 'Cartothèque',
    description: 'Des tiroirs de cartes anciennes recalées sur les relevés des éclaireurs.',
    effect: 'Une fois par semaine, révèle un site caché par niveau. Niveau maximum 5',
  },
  [BuildingCode.SHADOWS_DEN]: {
    name: 'Repaire',
    description: 'Une cave sans adresse, des leurres et de faux plans laissés en évidence.',
    effect: 'Les espions ennemis visant la ville réussissent 10 % moins souvent par niveau. Niveau maximum 5',
  },
}

export const BuildingFamilyLabels: Record<BuildingFamily, string> = {
  [BuildingFamily.PRODUCTION]: 'Production',
  [BuildingFamily.STORAGE]: 'Stockage',
  [BuildingFamily.MILITARY]: 'Militaire',
  [BuildingFamily.SPECIAL]: 'Spécial',
}
