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
    description: 'Sous des bâches rapiécées tendues sur de vieilles armatures de serre, les lits de culture fument dans une chaleur moite. Les champignons poussent sur ce que les ruines donnent : sciure, carton mâché, paille, vieux chiffons. Des tuyaux percés les brumisent jour et nuit, et les cueilleurs remplissent leurs paniers avant l\'aube, quand l\'air est encore frais. Depuis l\'Effondrement, rien n\'a nourri autant de bouches avec si peu de terre.',
    effect: 'Consomme de l\'énergie. Produit des champignons'
  },
  [BuildingCode.MUSHROOM_WAREHOUSE]: {
    name: 'Entrepôt de champignon',
    description: 'Un champignon cueilli ne pardonne pas : quelques jours au soleil et il n\'en reste qu\'une bouillie noire. Alors on creuse à moitié sous terre, on isole les murs avec des panneaux arrachés aux tours et l\'on y rebranche de vieux climatiseurs qui toussent toute la nuit. Les caisses s\'alignent sur des étagères jusqu\'au plafond, chacune marquée à la craie de sa date de récolte. Il y règne une odeur de cave et d\'humus que les gardiens ne sentent plus.',
    effect: 'Stocke des champignons'
  },
  [BuildingCode.RECYCLING_PLANT]: {
    name: 'Centre de recyclage',
    description: 'Le monde d\'avant a laissé derrière lui des montagnes de plastique : bouteilles, coques de téléphones, emballages, jouets décolorés par le soleil. Ici, on les jette par pelletées sur des tapis roulants qui grimpent jusqu\'à une tour de broyage rouillée. De l\'autre côté pleuvent des paillettes propres, triées par couleur, que l\'on fondra en tuiles, en tuyaux ou en crosses de fusil. Ce que nos ancêtres jetaient sans y penser est devenu la matière de toute chose.',
    effect: 'Consomme de l\'énergie. Produit du plastique'
  },
  [BuildingCode.PLASTIC_WAREHOUSE]: {
    name: 'Entrepôt de plastique',
    description: 'Derrière un grillage barbelé, les balles de plastique compressé s\'empilent en murailles bariolées, ceinturées de feuillards d\'acier. Un vieux chariot élévateur, ressuscité trois fois, les déplace en grinçant sous un pont roulant démonté dans un port ensablé. Le magasinier reconnaît chaque pile à sa couleur et sait d\'où elle vient ; pour lui, un hangar plein vaut mieux qu\'un rempart. Les nuits de tempête, on entend la tôle ondulée chanter sous le sable.',
    effect: 'Stocke du plastique'
  },
  [BuildingCode.RESEARCH_LAB]: {
    name: 'Laboratoire de recherche',
    description: 'Des vitres dépareillées, des paillasses taillées dans des portes d\'ascenseur, des microscopes réparés à la colle et à la patience. Les chercheurs y passent des nuits entières à déchiffrer des notices à demi effacées et à refaire des expériences dont plus personne ne connaît le but. Sur le toit, une petite parabole écoute un ciel qui ne répond plus. On murmure que chaque découverte faite ici n\'est qu\'un souvenir retrouvé du monde d\'avant.',
    effect: 'Consomme de l\'énergie. Débloque les technologies et réduit le temps de recherche de 10% par niveau'
  },
  [BuildingCode.CLONING_FACTORY]: {
    name: 'Usine de clonage',
    description: 'Une longue halle faite de conteneurs et de modules d\'hôpital récupérés, où des rangées de cuves baignent dans une lueur verdâtre. Dans chacune flotte une silhouette encore endormie, reliée aux pompes par des grappes de tubes. Faire naître et grandir un enfant prend des années que les colonies n\'ont plus ; la cuve, elle, rend un adulte en quelques saisons. Entre les rangées, les préposés en tablier parlent à voix basse, comme dans une nurserie.',
    effect: 'Consomme de l\'énergie. Débloque les troupes et réduit le temps de recrutement de 10% par niveau'
  },
  [BuildingCode.SOLAR_PANEL]: {
    name: 'Panneau solaire',
    description: 'Le soleil est la seule richesse que l\'Effondrement n\'a pas raréfiée : il cogne plus fort chaque été, sur une terre qui n\'en finit pas de sécher. Au bord de la ville, des panneaux de toutes tailles s\'alignent sur des châssis soudés, arrachés aux toits et aux champs solaires abandonnés. Chaque matin, un homme passe le long des rangées avec un chiffon humide pour en essuyer la poussière. Le soir, quand le disque rouge s\'enfonce dans la brume, les batteries ronronnent jusqu\'à l\'aube.',
    effect: 'Produit de l\'énergie'
  },
  [BuildingCode.CENTRAL_INDUCTOR]: {
    name: 'Inducteur central',
    description: 'Au cœur d\'un anneau de béton armé, un noyau électromagnétique colossal arrache la matière à elle-même et la change en plasma. C\'est l\'héritier rafistolé des cellules que le monde d\'avant savait construire, et que plus personne ne comprend tout à fait. Sa lueur violette pulse à travers les évents, les lampes d\'alarme clignotent sans raison et l\'air sent l\'ozone à cent pas. Aucun entrepôt ne saurait l\'enfermer : le plasma reste où il est né, en équilibre, affamé.',
    effect: 'Consomme beaucoup d\'énergie. Produit du plasma. Stockage illimité'
  },
  [BuildingCode.COMMAND_CENTER]: {
    name: 'Centre de commandement',
    description: 'À moitié enterré dans les fondations d\'un ancien immeuble de bureaux, le bunker de commandement ne dort jamais. Sur la grande table, les cartes sont criblées d\'épingles, de fils tendus et de traits de crayon gras effacés cent fois. Les radios crachent des voix lointaines, les coursiers entrent hors d\'haleine et repartent avec un ordre plié dans la poche. Coordonner des colonnes dispersées sur des terres hostiles, c\'est d\'abord savoir où elles se trouvent.',
    effect: 'Consomme de l\'énergie. Chaque niveau ajoute un mouvement simultané à tout l\'empire. Dès le niveau 1, débloque une file de recrutement dans la ville'
  },
  [BuildingCode.UNDERGROUND_SHELTER]: {
    name: 'Abri souterrain',
    description: 'Une trappe renforcée, une rampe de béton, puis des portes de chambre forte qui ne s\'ouvrent que de l\'intérieur. Sous les ruines, on y descend les réserves à la lueur des lampes, caisse après caisse, avant que les pillards ne franchissent les murs. Les anciens se souviennent d\'abris semblables pendant les années de l\'Effondrement, quand on attendait en bas que les incendies passent. Les pillards emportent ce qu\'ils voient ; ce qui dort ici, ils ne le trouvent pas.',
    effect: 'Protège une quantité fixe de plastique, de champignons, de plasma et d\'eau pure contre le pillage'
  },
  [BuildingCode.CITY_WALL]: {
    name: 'Enceinte',
    description: 'Un fossé sec, un talus de terre damée, puis un mur de ferraille soudée : portières de voitures, flancs de conteneurs, panneaux routiers arrachés aux autoroutes. Une ville qui veut durer commence par tracer sa limite. Sur le chemin de ronde, les guetteurs se relaient jour et nuit et connaissent chaque brèche colmatée par le nom de celui qui l\'a réparée. Derrière le mur, on peut dormir ; devant, c\'est le reste du monde.',
    effect: 'Chaque niveau donne 20 points de défense et réduit le temps de fortification de 10%. Hors du plafond de niveaux de bâtiments de la ville'
  },
  // Slice 077.
  [BuildingCode.REFECTORY]: {
    name: 'Réfectoire',
    description: 'Une ancienne halle de marché, ses tables de chantier alignées sous les poutres. Matin et soir, la garnison y défile, gamelle en main, devant les marmites où mijote le bouillon de champignons des réserves de la ville. Les intendants y tiennent le registre des rations au gramme près : rien ne se perd, rien ne se vole, et un soldat bien nourri coûte moins cher qu\'un soldat qui se sert lui-même.',
    effect: 'Réduit l\'entretien des troupes en ville ici (garnison et renforts alliés) : divisé par 1 + 8 % par niveau'
  },
  // Slice 074.
  [BuildingCode.CITY_EXTENSION]: {
    name: 'Agrandissement',
    description: 'Un jour, on démonte un pan du vieux mur et on le replante cinquante pas plus loin. Entre les deux, il n\'y a encore que des cordeaux tendus, des piquets et des tas de gravats que l\'on trie à la main. Puis les grues de fortune hissent les premiers conteneurs, les échafaudages de tuyaux montent, et une rue neuve sort de la poussière. Chaque fois que la ville repousse ses bords, il faut nourrir plus de bouches et garder plus de mur, mais personne ne veut revenir en arrière.',
    effect: 'Chaque niveau ajoute 50 niveaux au plafond de niveaux de bâtiments de la ville. Hors de ce plafond. Niveau maximum 6'
  },
  [BuildingCode.WATER_PURIFIER]: {
    name: 'Purificateur d\'eau',
    description: 'De vieilles citernes reconverties en tours de charbon, des membranes récupérées tendues sur des cadres, des alambics de verre qui ruissellent sous le soleil. L\'eau descend d\'étage en étage, de plus en plus claire, jusqu\'à la grande cuve où elle brille du seul bleu propre de la ville. Devant le robinet, la file ne désemplit pas et les bidons passent de main en main. Ce qui est rare devient monnaie : ici, on paie en eau pure.',
    effect: 'Consomme de l\'énergie. Produit de l\'eau pure, la monnaie de la bourse de faction. Stockage illimité'
  },
  [BuildingCode.RADIATION_DOME]: {
    name: 'Coupole antiradiations',
    description: 'Des arceaux de tubes soudés, tendus de bâches plombées et de plaques de toiture récupérées, enjambent les ateliers et les serres. Quand le ciel vire au jaune et que les compteurs se mettent à crépiter, on rabat les volets et l\'on continue de travailler à la lueur des lampes. La coupole ne retient pas tout : la poussière finit toujours par passer sous les joints. Mais la ville ne s\'arrête plus à chaque tempête.',
    effect: 'Réduit de 4 points par niveau la baisse de production due aux tempêtes radioactives dans la ville (−30 % → −10 % au niveau 5). Niveau maximum 5',
  },
  [BuildingCode.TRADING_POST]: {
    name: 'Comptoir d\'échange',
    description: 'Un guichet blindé derrière une grille d\'acier, une balance de laiton et des registres aux pages gondolées par la chaleur. On y traite avec les autres colonies de la faction sans jamais ouvrir les portes de la ville : des bidons d\'eau pure contre des caisses, des promesses contre des tampons. Le marchand de service compte tout deux fois et ne sourit qu\'une fois l\'affaire inscrite. Dehors, les porteurs chargent les charrettes en jurant contre la poussière.',
    effect: 'Donne accès à la bourse de faction. Chaque niveau permet un ordre ouvert de plus dans la ville'
  },
  [BuildingCode.RELIQUARY]: {
    name: 'Reliquaire',
    description: 'Sous la ville, une chambre forte creusée dans les restes d\'un ancien laboratoire, fermée par une porte que deux gardes ne quittent pas des yeux. À l\'intérieur, des établis encombrés d\'instruments, des fentes de lumière et le silence de ceux qui manipulent ce qu\'ils ne comprennent pas encore. On y garde, on y étudie et on y reconstitue ce que les ruines ont laissé de plus étrange. Ceux qui y travaillent parlent peu de ce qu\'ils y voient.',
    effect: 'Protège les reliques de la ville contre le vol (8 % par niveau). Niveau 2 : étudier leurs pouvoirs inconnus. Niveau 3 : reconstituer une relique. Niveau 5 : éveiller une relique en sommeil. Niveau maximum 5'
  },
  // Slice 060.
  [BuildingCode.TERRAFORMING_STATION]: {
    name: 'Station de terraformation',
    description: 'Des tarières qui grincent, des pompes qui remontent une eau tiède des profondeurs, des serres de semis sous des filets d\'ombrage. Aux murs du bureau, des cartes du sous-sol épinglées et annotées à la main, couche après couche. Les ouvriers étalent le compost à la pelle et orientent de vieux miroirs vers le soleil, sans jamais promettre de miracle. Dans une ville toute grise, c\'est le seul coin de terre humide et verte, et chacun vient le regarder reverdir.',
    effect: 'Lance des chantiers qui relèvent pour toujours les coefficients de la case de la ville (plastique, champignon, eau, solaire), jusqu’à ×3,5. Petit chantier au niveau 1, Chantier au niveau 4, Grand chantier au niveau 8 ; les niveaux 9 et 10 raccourcissent les chantiers de 5 % chacun. Fixe aussi la taille des aménagements envoyés aux avant-postes. Niveau maximum 10',
  },
  // Guild exclusives (slice 056): neutral names; catalogues show the viewer's faction name from `guild`.
  [BuildingCode.BUILDERS_WORKSHOP]: {
    name: 'Atelier d’architecture',
    description: 'Selon les villes, on s’y penche sur des tables à dessin, on y lit les nœuds des plus vieilles racines ou l’on y tamponne des liasses de plans contresignés. Partout règne la même obsession : bâtir au-delà de ce que l’on croyait possible. Les maquettes s’entassent sur les étagères, faites de ferraille, de bois flotté et de chutes de plastique. Une règle de métal est accrochée au mur, et l’on raconte qu’elle a mesuré la première maison d’après l’Effondrement.',
    effect: 'Surélévation : un bâtiment par niveau et par ville monte d’un niveau au-dessus de son maximum, pour 3 × le coût du dernier niveau. Niveau maximum 5',
  },
  [BuildingCode.SCHOLARS_LIBRARY]: {
    name: 'Bibliothèque',
    description: 'Des rayonnages qui ploient sous les livres sauvés et les carnets recopiés à la main ; ailleurs, des bocaux de cultures étiquetés ou des registres sous verre. Les lampes sont basses, les voix aussi. Chaque emprunt est daté dans un grand registre et chaque page abîmée est recousue avec soin, car plus personne n’imprime rien. Les lecteurs y viennent chercher une réponse et repartent presque toujours avec trois nouvelles questions.',
    effect: '+4 % de vitesse de recherche par niveau pour les recherches lancées depuis la ville ; le niveau 5 ouvre le Transfert de savoir. Niveau maximum 10',
  },
  [BuildingCode.MERCHANTS_HOUSE]: {
    name: 'Maison de négoce',
    description: 'Une grande balance au milieu de la pièce, un comptoir usé par les coudes et un tableau des cours que l’on réécrit à la craie chaque matin. Les sacs de plastique entrent par une porte, les caisses de vivres sortent par l’autre, et le négociant prend sa part au passage sans que personne y trouve à redire. On y parle vite, on y pèse tout, on n’y fait crédit à personne. Ici, la valeur des choses tourne avec le vent, et le négociant le sent tourner avant les autres.',
    effect: 'Convertit plastique, champignon et plasma entre eux à (60 + 3 × niveau) % de leur valeur, jusqu’à 20 000 unités par niveau et par jour. Niveau maximum 10',
  },
  [BuildingCode.HAULERS_RELAY]: {
    name: 'Relais routier',
    description: 'Au bord de la route, un abri de tôle, une citerne tiède et un grand tableau où l’on note chaque soir les routes praticables, les gués à sec et les ponts tombés. Les convois s’y arrêtent le temps de boire, de changer d’équipage et d’échanger les nouvelles. Les routiers gravent des messages dans le métal des murs pour ceux qui passeront après eux. Celui qui connaît la route arrive avant les autres ; souvent, il est même le seul à arriver.',
    effect: 'Les mouvements qui partent de la ville ou y arrivent vont 5 % plus vite par niveau ; au niveau 3, tracer une route une fois par semaine. Niveau maximum 5',
  },
  [BuildingCode.ARMY_BARRACKS]: {
    name: 'Caserne d’élite',
    description: 'Des dortoirs propres, des lits faits au carré et une cour d’exercice où la poussière ne retombe jamais tout à fait. Les instructeurs ont survécu à plus de batailles qu’ils n’en racontent ; ils parlent peu et corrigent chaque geste. Les recrues y apprennent à marcher ensemble, à tomber sans se blesser, à se relever sans attendre l’ordre. On en sort plus dur, plus rapide, et rarement tel qu’on y est entré.',
    effect: '−3 % sur le temps de recrutement de toutes les unités de la ville par niveau. Niveau maximum 10',
  },
  [BuildingCode.WARDENS_REPAIR]: {
    name: 'Atelier de réparation',
    description: 'Des pièces de rechange classées par calibre sur des rayonnages de fer, des bonbonnes de gaz alignées le long du mur et un poste à souder qui ne refroidit jamais. Les soudeurs de garde dorment habillés, les gants à portée de main. Quand un mur fume encore après l’assaut, ils sont déjà dehors à redresser les tôles et à recoller ce qui peut l’être. Ils disent qu’une défense n’est vraiment perdue que le jour où plus personne ne vient la réparer.',
    effect: 'Après chaque défense de la ville, remet sur pied (5 × niveau) % des défenses détruites. Niveau maximum 10',
  },
  [BuildingCode.DIGGERS_MAPPER]: {
    name: 'Cartothèque',
    description: 'Des tiroirs entiers de cartes d’avant, jaunies et déchirées, que l’on recale patiemment sur les relevés frais des éclaireurs. Les routes disparues y côtoient les ravines nouvelles, et les cartographes tracent au crayon ce que les vieilles feuilles ignoraient. Une grande carte couvre le mur du fond, criblée d’épingles et de points d’interrogation. C’est souvent là, entre deux feuilles qui ne coïncident pas, que l’on devine un endroit oublié.',
    effect: 'Une fois par semaine, révèle un site caché par niveau. Niveau maximum 5',
  },
  [BuildingCode.SHADOWS_DEN]: {
    name: 'Repaire',
    description: 'Une cave sans enseigne, au bout d’une ruelle que personne n’emprunte jamais deux fois. À l’intérieur, des leurres, de faux plans laissés bien en évidence et des cartes dont les vraies routes ont été soigneusement effacées. Ceux qui y travaillent n’ont pas de nom, seulement des habitudes. Les espions venus du dehors y trouvent toujours ce qu’ils cherchent, et c’est précisément ce qu’on voulait leur faire trouver.',
    effect: 'Les espions ennemis visant la ville réussissent 10 % moins souvent par niveau. Niveau maximum 5',
  },
}

export const BuildingFamilyLabels: Record<BuildingFamily, string> = {
  [BuildingFamily.CITY]: 'Ville',
  [BuildingFamily.PRODUCTION]: 'Production',
  [BuildingFamily.STORAGE]: 'Stockage',
  [BuildingFamily.MILITARY]: 'Militaire',
  [BuildingFamily.SPECIAL]: 'Spécial',
}
