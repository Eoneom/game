import { TechnologyCode } from '@eoneom/api-client'

import { TechnologyBranch } from '#technology/branch'

interface TechnologyTranslation {
  name: string
  description: string
  effect: string
}

export const TechnologyTranslations: Record<TechnologyCode, TechnologyTranslation> = {
  [TechnologyCode.ARCHITECTURE]: {
    name: 'Architecture',
    description: 'Sur une table à dessin, des plans de quartiers fortifiés tracés à la main, maintenus par des clés à molette et une tasse de thé froid. L\'architecte compte chaque poutre récupérée, chaque pan de mur porteur, chaque escalier qui peut servir deux fois. On ne construit plus pour faire beau, mais pour tenir, serrer, empiler et ne rien perdre. Les tours du monde d\'avant étaient immenses et creuses ; les nôtres sont petites et pleines.',
    effect: 'Débloque des bâtiments et réduit le temps de construction de 10% par niveau'
  },
  [TechnologyCode.REPLICATION_CATALYST]: {
    name: 'Catalyseur de réplication',
    description: 'Goutte à goutte, par un serpentin de cuivre, le catalyseur vert tombe dans le bain nutritif des cuves de clonage. Sa formule a été reconstituée à partir de notices à demi brûlées et de flacons vides retrouvés dans un hôpital effondré. Les clones qu\'il baigne grandissent plus vite, et les préposés le dosent avec la prudence de ceux qui ont déjà vu une cuve tourner mal. Personne n\'aime son odeur sucrée, mais personne ne voudrait s\'en passer.',
    effect: 'Accélère la production de troupes de 10% par niveau'
  },
  [TechnologyCode.OUTPOST_LOGISTICS]: {
    name: 'Logistique des avant-postes',
    description: 'Sous un auvent de fortune, les caisses, les fûts et les sacs sont rangés sur des palettes numérotées, et une poulie hisse un filet de vivres jusqu\'aux étagères du haut. Le logisticien tient son registre d\'une écriture minuscule, pour économiser le papier. Un avant-poste bien tenu, dit-il, c\'est un avant-poste où l\'on sait à chaque instant ce qui manque. Et où chaque recoin, chaque poutre, chaque dessous d\'escalier sert enfin à quelque chose.',
    effect: 'Augmente la capacité de stockage des avant-postes de 40% par niveau (base 2000 plastique / 1500 champignons)'
  },
  [TechnologyCode.OUTPOST_EXPANSION]: {
    name: 'Expansion des avant-postes',
    description: 'Sur la table de campagne, une carte des terres désolées dessinée à la main, et de petits avant-postes taillés dans le bois, reliés à la ville par des ficelles tendues. Chaque ficelle est une route de ravitaillement, un relais, un convoi qui doit arriver à l\'heure. Plus le réseau s\'étend, plus il faut de bras, de bêtes ou de machines pour le garder vivant. Les stratèges déplacent les épingles avec lenteur : une ficelle qui casse, c\'est un poste qu\'on n\'entend plus.',
    effect: '+5 avant-postes max par niveau (base 15)'
  },
  [TechnologyCode.PHOTOVOLTAIC_OPTIMIZATION]: {
    name: 'Optimisation photovoltaïque',
    description: 'Sous une loupe éclairante, une cellule solaire fendue est ressoudée fil par fil, puis posée sous un appareil à aiguille qui tremble au moindre rayon. Les techniciens trient les cellules par plateaux, nettoient les contacts et reprennent les soudures que la chaleur a craquelées. Le monde d\'avant fabriquait ces plaques par millions et les jetait au premier défaut. Nous, nous les réparons une à une, jusqu\'à ce qu\'elles rendent plus qu\'au premier jour.',
    effect: 'Augmente la production d\'énergie des panneaux solaires de 15% par niveau'
  },
  [TechnologyCode.BALLISTIC_ALLOYS]: {
    name: 'Alliages balistiques',
    description: 'Glissières d\'autoroute, châssis de voitures, poutrelles de tours effondrées : tout l\'acier du monde d\'avant finit un jour sur l\'enclume. Dans la forge du bunker, on le chauffe au rouge, on le replie, on le trempe dans un bac d\'huile qui siffle et crache. Les ogives qui en sortent percent des blindages que l\'ennemi croyait sûrs. Les forgerons travaillent torse nu dans une pluie d\'étincelles, et leurs marteaux rythment les nuits de toute la ville.',
    effect: 'Augmente l\'attaque des troupes de combat de 3% par niveau'
  },
  [TechnologyCode.ORGANIC_PLATING]: {
    name: 'Blindage organique',
    description: 'Dans des cuves de verre alignées contre le mur du laboratoire, des plaques de blindage poussent lentement sur un lit de mycélium. On les récolte pâles, nervurées, presque tièdes, puis on les suspend à sécher sur des râteliers comme du linge. Une fois durcies, elles arrêtent un éclat de métal et ne pèsent presque rien sur les épaules. Les combattants s\'en moquent d\'abord à cause de l\'odeur, puis ne veulent plus rien porter d\'autre.',
    effect: 'Augmente la vie des troupes de combat de 3% par niveau'
  },
  [TechnologyCode.TACTICAL_PROPULSION]: {
    name: 'Propulsion tactique',
    description: 'Dans une cour noircie, un réacteur dorsal est fixé sur un banc d\'essai, et un jet de plasma violet hurle contre le béton. Derrière une plaque de blindage, un ingénieur aux lunettes de soudeur note chaque vibration dans un carnet couvert de suie. Ces propulseurs, rebâtis à partir de cellules d\'avant, permettent aux combattants de fondre sur leur cible avant qu\'elle ait levé les yeux. Le sol de la cour, lui, garde la marque de chaque essai.',
    effect: 'Augmente la vitesse des troupes de combat de 4% par niveau (le mouvement garde la vitesse de l\'unité la plus lente)'
  },
  [TechnologyCode.ADVANCED_RECYCLING]: {
    name: 'Recyclage avancé',
    description: 'Sur la chaîne de tri, les déchets broyés défilent sous des tambours aimantés et des trieurs optiques aux petites lampes cyan. Bouchons, coques, films, emballages : chaque paillette trouve son bac, chaque couleur sa filière. Les premiers recycleurs jetaient la moitié de ce qui passait sous leurs mains ; les nouveaux ne jettent presque plus rien. On dit qu\'un bon trieur reconnaît au toucher le plastique d\'une bouteille de celui d\'un jouet.',
    effect: 'Augmente la production de plastique (usines et troupes) de 5% par niveau'
  },
  [TechnologyCode.AGRONOMY]: {
    name: 'Agronomie',
    description: 'Dans un vieux parking souterrain, les étagères de culture montent jusqu\'au plafond, noyées dans la brume des buses. Des jauges de substrat, des thermomètres, des carnets où l\'on note l\'humidité heure par heure : rien n\'est laissé au hasard. Les agronomes ont appris quel mélange de paille et de sciure fait pousser les plus beaux chapeaux, et sous quelle lumière ils s\'arrondissent. Leurs secrets se transmettent à voix basse, comme des recettes de famille.',
    effect: 'Augmente la production de champignons (fermes et troupes) de 5% par niveau'
  },
  // Slice 077.
  [TechnologyCode.RATIONING]: {
    name: 'Rationnement',
    description: 'Des tableaux à la craie dans chaque cantine, des tickets numérotés, des balances vérifiées chaque semaine. Les intendants ont appris à compter les bouches et les bols, à sécher ce qui ne se mange pas tout de suite, à ne rien laisser pourrir. Une armée qui mange à heure fixe mange moins, et mieux.',
    effect: 'Réduit l\'entretien de toutes vos troupes : divisé par 1 + 5 % par niveau'
  },
  [TechnologyCode.FIELD_RATIONS]: {
    name: 'Vivres de campagne',
    description: 'Galettes de champignons pressées, bouillon en poudre, bocaux scellés à la cire : de quoi tenir des jours loin des marmites de la ville. Chaque colonne part avec ses sacs de vivres, pesés et comptés, et ne revient plus affamée.',
    effect: 'Réduit l\'entretien de vos troupes en campagne (en mouvement, en avant-poste, en poste) : divisé par 1 + 5 % par niveau'
  },
  [TechnologyCode.STORAGE_COMPRESSION]: {
    name: 'Compression',
    description: 'Une presse hydraulique gémit, et un tas de plastique en vrac devient un cube dense, cerclé de feuillards d\'acier. Les manomètres de laiton tremblent à chaque coup de piston. Dans les entrepôts, les cubes s\'empilent au cordeau, sans un vide entre eux, et les champignons séchés suivent le même chemin dans des sacs pressés à la main. Là où l\'on manquait de place, on en trouve soudain, et chaque recoin gagné est une récolte sauvée.',
    effect: 'Augmente la capacité des entrepôts de plastique et de champignons des villes de 10% par niveau'
  },
  [TechnologyCode.PLASMA_CONTAINMENT]: {
    name: 'Confinement plasma',
    description: 'Dans une chambre renforcée, un anneau magnétique tient en suspens une sphère de plasma, calme comme une lune violette. Les émetteurs de champ bourdonnent tout autour, et leur reflet tremble sur le béton humide. Chaque correction d\'équilibre, chaque bobine réenroulée arrache au noyau un peu de ce qu\'il perdait autrefois en éclairs et en chaleur. Les techniciens parlent au plasma à voix basse, comme à une bête qu\'il ne faut pas réveiller.',
    effect: 'Augmente la production de plasma de 5% par niveau'
  },
  [TechnologyCode.FORTIFICATION]: {
    name: 'Fortification',
    description: 'Coupez l\'un de nos murs en deux et vous y verrez ceci : du béton de récupération truffé de ferraille, des plaques de blindage superposées comme des écailles, et des câbles de tir redondants qui courent dans l\'épaisseur comme des veines. Si l\'un est tranché, un autre prend le relais. Les bâtisseurs le répètent aux apprentis : une défense ne doit jamais dépendre d\'une seule chose. C\'est une leçon que les années de l\'Effondrement ont fait payer cher.',
    effect: 'Augmente l\'attaque et la vie des défenses de 3% par niveau. Débloque la tourelle, le générateur de bouclier et la batterie plasma'
  },
  [TechnologyCode.ESPIONAGE]: {
    name: 'Espionnage',
    description: 'Allongé dans les ruines d\'une tour de verre, un observateur n\'a pas bougé depuis l\'aube. À côté de lui, un relais d\'écoute bricolé : une antenne de fil tendue entre deux fenêtres brisées, un casque, une vieille radio qui grésille. Il apprend les relèves des sentinelles, les heures des convois, les noms que l\'on crie dans les cours. L\'art de voir sans être vu demande surtout une chose que personne n\'enseigne : une patience infinie.',
    effect: 'Débloque l\'ordre « Espionner » pour les éclaireurs. Chaque niveau au-dessus de la Détection adverse améliore les chances de succès et le détail des rapports'
  },
  [TechnologyCode.DETECTION]: {
    name: 'Détection',
    description: 'Des capteurs de vibration plantés dans la terre sèche, des balises de proximité qui clignotent au sommet de leurs perches et, dans une cabane de sacs de sable, un écran rond où dansent de pâles échos. La nuit, le guetteur ne quitte pas l\'écran des yeux et écoute le sol à travers un casque. Une colonne qui avance fait trembler la terre bien avant d\'apparaître à l\'horizon. Encore faut-il quelqu\'un pour l\'entendre.',
    effect: 'Signale les attaques entrantes : cible et heure d\'arrivée au niveau 1, attaquant au niveau 2, taille de l\'armée au niveau 3, composition exacte à partir du niveau 4. Protège aussi contre les espions'
  },
  [TechnologyCode.METEOROLOGY]: {
    name: 'Météorologie',
    description: 'Sur le toit du laboratoire, une girouette tordue, un baromètre à aiguille et des ballons de sonde rapiécés. Les relevés s\'empilent dans des cahiers d\'écolier. Quelqu\'un a retrouvé, dans les archives d\'un aérodrome, comment charger des fusées de sels d\'argent pour faire pleuvoir un nuage avant qu\'il n\'arrive. Ça ne marche pas toujours. Ça marche assez.',
    effect: 'Niveau 1 : débloque l\'ensemencement des tempêtes et des brumes (trouée de rayon 1). Niveau 2 : trouée de rayon 2. Niveau 3 : coût de l\'ensemencement −25 %. Niveau maximum 3',
  },
  // Guild exclusives (slice 056): neutral names; catalogues show the viewer's faction name from `guild`.
  [TechnologyCode.BUILDERS_PREFAB]: {
    name: 'Préfabrication',
    description: 'Des panneaux moulés à l’avance, numérotés à la peinture, empilés dans la cour en attendant leur tour. Qu’ils soient de polymère, de mycélium taillé ou d’acier au gabarit réglementaire, ils s’emboîtent sans plan l’un dans l’autre, comme si chaque mur se souvenait de sa place. Une grue les dépose, deux ouvriers les verrouillent, et la maison monte avant la nuit. Les vieux bâtisseurs grognent qu’on ne construit plus : on assemble.',
    effect: '−3 % sur le coût des bâtiments par niveau. Niveau maximum 10',
  },
  [TechnologyCode.SCHOLARS_REVERSE]: {
    name: 'Rétro-ingénierie',
    description: 'Démonter un prototype sans le tuer : tout l’art est là. Sur l’établi, chaque vis est rangée dans l’ordre où elle est sortie, chaque pièce reçoit une étiquette et un croquis. On avance d’un geste à la fois, en retenant son souffle, car un seul faux mouvement peut effacer ce que le monde d’avant a mis des années à inventer. Les meilleurs disent qu’il faut écouter un objet longtemps avant d’oser l’ouvrir.',
    effect: 'Étude des reliques 15 % plus rapide par niveau. Niveau maximum 5',
  },
  [TechnologyCode.SCHOLARS_METHOD]: {
    name: 'Méthode',
    description: 'Un grand tableau couvert de notes épinglées, divisé en colonnes, et devant chaque colonne une équipe penchée sur sa propre table. Les uns mesurent, les autres comparent, d’autres encore recopient au propre ce que la veille a appris. Chacun sait ce que fait son voisin et personne ne refait le travail d’un autre. On croyait que le savoir avançait par éclairs de génie ; il avance surtout parce que quelqu’un tient le tableau à jour.',
    effect: 'Une place de plus dans la file de recherche aux niveaux 5 et 10. Niveau maximum 10',
  },
  [TechnologyCode.DIGGERS_STRATIGRAPHY]: {
    name: 'Stratigraphie',
    description: 'Lire le sol couche par couche, comme on lit un livre en commençant par la fin. D’abord la cendre, grise et fine, puis le béton broyé des années de l’Effondrement, et plus bas encore des papiers, des fils, des objets du monde d’avant figés dans la terre. Le fouilleur plante ses repères et note tout, car chaque couche dit à quelle profondeur dort ce qu’on cherche. Un sol qu’on a appris à lire ne ment plus.',
    effect: '+2 % par niveau de chances qu’un événement de site donne un fragment. Niveau maximum 10',
  },
}

export const TechnologyBranchLabels: Record<TechnologyBranch, string> = {
  [TechnologyBranch.FOUNDATIONS]: 'Fondations',
  [TechnologyBranch.ARSENAL]: 'Arsenal',
  [TechnologyBranch.ECONOMY]: 'Économie',
  [TechnologyBranch.INTELLIGENCE]: 'Renseignement',
  [TechnologyBranch.GUILD]: 'Guilde',
}
