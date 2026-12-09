import { TroopCode } from '@eoneom/api-client'

interface TroopTranslation {
  name: string
  /** Lowercase plural for counted copy: « 40 explorateurs » (slice 078). */
  plural: string
  description: string
  effect: string
}

export const TroopTranslations: Record<TroopCode, TroopTranslation> = {
  [TroopCode.EXPLORER]: {
    name: 'Explorateur',
    plural: 'explorateurs',
    description: 'Une écharpe sur les épaules, des jumelles à la ceinture et un casque d\'écoute sur les oreilles, l\'éclaireuse part avant l\'aube et rentre quand on ne l\'attend plus. Elle sait se coucher dans la poussière jusqu\'à s\'y confondre, franchir une crête sans soulever de sable, lire un vallon au silence des oiseaux. Ce qu\'elle rapporte tient dans un carnet : une source, un gisement, des traces. La Confédération bâtit ses villes sur ses croquis.',
    effect: 'Récupère des informations sur le monde concernant les ressources à récupérer'
  },
  [TroopCode.SETTLER]: {
    name: 'Colon',
    plural: 'colons',
    description: 'Il porte sur le dos une ville entière, ou presque : des outils, des sachets de semences, un rouleau de couchage, des rations, une poulie et un plan plié dans une poche étanche. Le colon part avec le sourire de ceux qui savent qu\'ils ne reviendront pas. Là où il plantera son piquet, il y aura bientôt un puits, des murs et des enfants. Pour la Confédération, chaque ville nouvelle est une promesse tenue envers ceux d\'avant.',
    effect: 'Permet de coloniser un emplacement du monde en créant une nouvelle ville'
  },
  [TroopCode.LIGHT_TRANSPORTER]: {
    name: 'Transporteur léger',
    plural: 'transporteurs légers',
    description: 'Un buggy léger à la coque de polymère couleur sable, parcouru de fines veines turquoise qui s\'illuminent quand le moteur chauffe. Des caisses sanglées sur le plateau arrière, un conducteur emmitouflé contre le sable, et derrière lui un long panache de poussière. Il n\'est ni blindé ni armé, mais il relie villes et avant-postes avec une régularité d\'horloge. La Confédération l\'a toujours su : un peuple tient d\'abord par ses routes.',
    effect: ''
  },
  [TroopCode.FARMER]: {
    name: 'Fermier',
    plural: 'fermiers',
    description: 'Chapeau à larges bords, mains crevassées, une caisse de champignons fraîchement cueillis sous le bras : le fermier passe ses journées dans les tunnels de culture des avant-postes. Il connaît chaque lit à son odeur et sait dire, rien qu\'en touchant le substrat, si la récolte sera bonne. Il parle peu, se lève tôt et ne rentre jamais les mains vides. C\'est lui qui nourrit les villes, et il le sait sans jamais le dire.',
    effect: 'Récolte des champignons.'
  },
  [TroopCode.RECYCLER]: {
    name: 'Recycleur',
    plural: 'recycleurs',
    description: 'En combinaison orange et lunettes de protection, le recycleur trie à pleines mains ce que les ruines recrachent autour des avant-postes. Il sépare le bon plastique du mauvais d\'un geste sûr, sans presque regarder, et ses gants débordent de paillettes propres en fin de journée. La Confédération ne gaspille rien : un emballage d\'avant devient ici une tuile, une gourde, une pièce de moteur. Son tapis roulant ne s\'arrête qu\'à la nuit tombée.',
    effect: 'Récolte du plastique.'
  },
  [TroopCode.SEEKER]: {
    name: 'Traqueur',
    plural: 'traqueurs',
    description: 'Une silhouette mince drapée d\'une cape de mailles de câbles, qui glisse entre les ruines sans un bruit de pas. Ses optiques jumelles s\'ouvrent et se ferment comme des pupilles, enregistrant chaque source, chaque gisement, chaque mouvement. Les survivants qui l\'ont aperçu jurent qu\'il s\'est arrêté pour les regarder, puis qu\'il a repris sa route, indifférent. Il ne dort pas, ne mange pas, et n\'oublie rien.',
    effect: 'Récupère des informations sur le monde concernant les ressources à récupérer'
  },
  [TroopCode.ASSEMBLER]: {
    name: 'Assembleur',
    plural: 'assembleurs',
    description: 'Une lourde machine aux bras multiples, chargée de cadres de baies, de tambours de câbles et de pièces arrachées aux grandes salles mortes du monde d\'avant. Elle avance vers un emplacement que nul n\'a désigné à voix haute, et là, sans pause ni sommeil, elle commence à assembler. Bientôt, une ville-machine sort du sol, froide et silencieuse, piquetée de petites lueurs cyan. Personne n\'a jamais vu un assembleur hésiter.',
    effect: 'Permet de coloniser un emplacement du monde en créant une nouvelle ville'
  },
  [TroopCode.HAULER]: {
    name: 'Convoyeur',
    plural: 'convoyeurs',
    description: 'Une machine trapue montée sur chenilles, dont le corps n\'est qu\'un empilement de vieilles baies de serveurs reconverties en soutes. Ses tiroirs coulissent avec un chuintement net pour avaler les caisses, puis se referment sur elles. Il traverse les tempêtes de poussière à la même allure, sans dévier, sans jamais s\'arrêter pour personne. Quand il passe près d\'un campement, les enfants comptent ses voyants cyan pour deviner s\'il est plein.',
    effect: ''
  },
  [TroopCode.HARVESTER]: {
    name: 'Moissonneur',
    plural: 'moissonneurs',
    description: 'Une machine grêle aux manipulateurs d\'une délicatesse inattendue, penchée sur les lits de culture comme un horloger sur un mécanisme. Elle détache chaque champignon d\'un geste exact, l\'examine d\'un rayon froid, puis le scelle dans un conteneur hermétique. Elle n\'en mange aucun et ne sait sans doute pas pourquoi elle les cueille. Les cultivateurs qui l\'ont observée disent n\'avoir jamais vu de récolte aussi propre, ni aussi triste.',
    effect: 'Récolte des champignons.'
  },
  [TroopCode.RECLAIMER]: {
    name: 'Récupérateur',
    plural: 'récupérateurs',
    description: 'Des mâchoires broyeuses, des bras aimantés et un appétit sans fin pour les montagnes d\'électronique morte. Le récupérateur arrache le plastique et le métal aux carcasses de machines avec la même régularité, jour et nuit, sans jamais changer de rythme. Chaque écran, chaque coque, chaque câble est trié, compacté, emporté. Ce qui faisait penser le monde d\'avant finit en matière première pour en bâtir un autre, plus froid.',
    effect: 'Récolte du plastique.'
  },
  [TroopCode.LEGIONNAIRE]: {
    name: 'Légionnaire',
    plural: 'légionnaires',
    description: 'Son armure de polymère couleur sable semble avoir poussé sur lui plutôt qu\'été forgée : des articulations souples, des veines turquoise qui pulsent sous la surface, des liserés orange usés par le vent. Le légionnaire tient les garnisons et marche en tête des assauts, fusil contre l\'épaule. Il se bat pour l\'ordre que la Confédération reconstruit, une ville après l\'autre. Quand la ligne recule, c\'est autour de lui qu\'elle se reforme.',
    effect: 'Unité de combat de la Confédération.',
  },
  [TroopCode.INTERCEPTOR]: {
    name: 'Intercepteur',
    plural: 'intercepteurs',
    description: 'Un réacteur dorsal, une carabine courte et presque aucune protection : l\'intercepteur a tout sacrifié à la vitesse. Il bondit dans un souffle brûlant, traverse le champ de bataille en quelques battements de cœur et frappe avant que l\'ennemi ait fini d\'épauler. Les vétérans disent qu\'on ne le voit jamais arriver, seulement repartir. Dans la Confédération, on le choisit parmi ceux qui ont les nerfs les plus froids.',
    effect: 'Unité de frappe rapide.',
  },
  [TroopCode.SHOCK_TROOPER]: {
    name: 'Troupier de choc',
    plural: 'troupiers de choc',
    description: 'Lourdement cuirassé de polymère, les gantelets crépitant d\'arcs électriques, le troupier de choc est l\'élite qui ouvre les brèches. Il charge à travers les murs éventrés dans une odeur d\'ozone et de poussière brûlée, et sa décharge fige net les rangs adverses. Derrière lui s\'engouffre le reste de la colonne. La Confédération ne l\'envoie jamais en premier par hasard : il est la clé qu\'on tourne dans la serrure.',
    effect: 'Unité de perturbation de la Confédération.',
  },
  [TroopCode.ASSAULT_BEHEMOTH]: {
    name: 'Béhémoth d\'assaut',
    plural: 'béhémoths d\'assaut',
    description: 'Un colosse organo-mécanique perché sur de lourdes jambes, des plaques de polymère couleur sable sur une ossature d\'acier, un canon de siège posé sur l\'épaule. Il avance pas à pas sous le feu, sans hâte, et chacun de ses pas fait trembler les gravats. Ses veines turquoise brillent dans la fumée comme un signal pour ceux qui le suivent. Aucun mur de ferraille n\'a encore tenu bien longtemps devant lui.',
    effect: 'Plateforme d\'assaut lourde de la Confédération.',
  },
  [TroopCode.WAR_MACHINE]: {
    name: 'Machine de guerre',
    plural: 'machines de guerre',
    description: 'Une plateforme d\'assaut autonome, lourde et blindée, qui enjambe les gravats sur des pattes d\'acier gris. Ses bras sont des canons, et sa tête n\'est qu\'une fente d\'optique cyan qui balaie le terrain sans ciller. Elle avance lentement, inexorablement, et ne se retourne jamais sur ce qu\'elle a perdu. Les survivants ont appris à ne pas lui crier dessus : elle n\'entend que ce qu\'elle a décidé d\'écouter.',
    effect: 'Unité de combat de la Singularité.',
  },
  [TroopCode.DISRUPTOR]: {
    name: 'Perturbateur',
    plural: 'perturbateurs',
    description: 'Léger, agile, hérissé d\'antennes, le perturbateur file entre les ruines en émettant des impulsions de lumière cyan qui brouillent les radios et les nerfs. Il ne cherche pas à tuer, mais à désorganiser, à saturer, à faire douter. Les colonnes qu\'il harcèle n\'entendent plus leurs propres ordres. Puis il disparaît aussi vite qu\'il est venu, laissant derrière lui un grésillement qui met des heures à s\'éteindre.',
    effect: 'Unité d\'harcelement rapide.',
  },
  [TroopCode.PRIME_UNIT]: {
    name: 'Unité prime',
    plural: 'unités primes',
    description: 'Un soldat synthétique de forme humaine, aux plaques grises posées sur des faisceaux de fibre optique où courent de faibles lueurs. Derrière lui, dans la brume, d\'autres exactement semblables avancent au même pas, à la même distance, dans le même silence. L\'unité prime ne connaît ni la fatigue ni la peur, et sa ligne ne se rompt pas. Ce qui glace le plus ceux qui l\'affrontent, c\'est qu\'elle ne semble jamais en colère.',
    effect: 'Infanterie de ligne de la Singularité.',
  },
  [TroopCode.STRIKER_DRONE]: {
    name: 'Drone d\'assaut',
    plural: 'drones d\'assaut',
    description: 'Un essaim de drones aux rotors taillés dans de vieux ventilateurs de refroidissement, armés de lames d\'énergie qui sifflent dans l\'air. Ils plongent ensemble, frappent, puis se dispersent avant que la riposte ne trouve une cible. Leur bourdonnement monte et retombe comme une respiration. Les sentinelles qui l\'ont entendu une fois se réveillent encore la nuit au moindre bruit de ventilateur.',
    effect: 'Intercepteur autonome de la Singularité.',
  },
  [TroopCode.ASH_EMISSARY]: {
    name: 'Émissaire des cendres',
    plural: 'émissaires des cendres',
    description: 'Le visage couvert d\'un masque de cire et de suie, enveloppé de haillons couleur de cendre, l\'émissaire marche seul en avant de la marée. Il s\'arrête au crépuscule dans les ruines, la tête penchée, et écoute ce que les pierres ont encore à dire. Il ne parle à personne et n\'écrit rien : ce qu\'il a vu, il le murmure à l\'oreille des prêtres. Là où il est passé, on retrouve parfois un petit tas de cendre, posé comme une signature.',
    effect: 'Éclaireur de la Liturgie des cendres.',
  },
  [TroopCode.PYRE_PILGRIM]: {
    name: 'Pèlerin du bûcher',
    plural: 'pèlerins du bûcher',
    description: 'Il chemine appuyé sur un bâton où sont liées des reliques calcinées, un pot de braises fumantes pendu à la main. Chaque pas est une prière, chaque halte une litanie chantée à mi-voix. Là où le pèlerin plantera son bâton, ses frères bâtiront un autel, et autour de l\'autel, une cité. La Liturgie des cendres ne fonde pas de villes : elle allume des feux et attend que les fidèles viennent s\'y réchauffer.',
    effect: 'Permet de coloniser un emplacement en créant une nouvelle ville.',
  },
  [TroopCode.BONE_CART]: {
    name: 'Char d\'ossements',
    plural: 'chars d\'ossements',
    description: 'Un chariot grinçant dont les ridelles sont des côtes blanchies, liées à de la ferraille que les prêtres ont bénie dans la fumée. Il avance tiré par des pénitents encapuchonnés qui chantent pour se donner le pas, chargé de ballots, de bidons et d\'offrandes. Ses roues laissent dans la poussière deux sillons que les fidèles évitent de piétiner. On dit que chaque os du chariot appartenait à quelqu\'un qui voulait servir encore.',
    effect: '',
  },
  [TroopCode.SPORE_ACOLYTE]: {
    name: 'Acolyte des spores',
    plural: 'acolytes des spores',
    description: 'Sous son masque de cendre au long bec, l\'acolyte veille sur des coupes emplies de cendre où poussent des champignons pâles. Pour la Liturgie, ce ne sont pas des récoltes mais des offrandes vivantes, nées de ce qui a brûlé. Il les retourne avec une lenteur rituelle, murmure une prière à chacune et ne les cueille qu\'au son de la cloche. Les fidèles ne mangent rien qui n\'ait d\'abord été béni par la cendre.',
    effect: 'Récolte des champignons.',
  },
  [TroopCode.SCRAP_LECTOR]: {
    name: 'Lecteur de ferraille',
    plural: 'lecteurs de ferraille',
    description: 'Un bandeau de câbles de cuivre tressés et de petites cartes électroniques lui ceint le front comme une couronne. Le lecteur de ferraille s\'agenouille devant les carcasses de machines mortes et les déchiffre avec ses outils rituels, comme on lit les entrailles d\'une bête. Il en tire le plastique, morceau par morceau, en psalmodiant les mots gravés sur les plaques. Pour lui, chaque machine est un texte, et chaque texte une confession.',
    effect: 'Récolte du plastique.',
  },
  [TroopCode.PENITENT_HORDE]: {
    name: 'Horde pénitente',
    plural: 'hordes pénitentes',
    description: 'Une masse serrée de pénitents encapuchonnés, fouets de barbelé au poing, sous des bannières de toile cendrée qui claquent au vent. Ils avancent en chantant d\'une voix rauque, et chaque coup reçu est accueilli comme une absolution. La horde ne recule pas, ne se disperse pas : elle tient la ligne une minute de trop, celle que personne d\'autre n\'aurait tenue. Après la bataille, les survivants pansent leurs plaies avec de la cendre, en remerciant.',
    effect: 'ATK 14 · DEF 8 · VIE 10',
  },
  [TroopCode.WRAITH_LANCER]: {
    name: 'Lancier spectre',
    plural: 'lanciers spectres',
    description: 'Pâle comme un mort, le lancier jaillit de la brume cendrée sans un cri, sa longue lance coiffée d\'une braise qui rougeoie. On ne l\'entend pas venir ; on voit seulement la lueur, puis la blessure. Avant que la riposte ne s\'organise, il s\'est déjà fondu dans la brume, si bien qu\'on se demande s\'il a jamais été là. Les fidèles disent que les spectres sont ceux que le feu a refusé de prendre.',
    effect: 'ATK 22 · DEF 2 · VIE 3',
  },
  [TroopCode.HEMORRHAGE_CULTIST]: {
    name: 'Cultiste hémorragique',
    plural: 'cultistes hémorragiques',
    description: 'Les bras couverts d\'entailles fraîches et de marques rituelles cramoisies, une lame dans chaque main, le cultiste entre en transe bien avant la bataille. Il ouvre lui-même ses veines pour offrir son sang à la cendre, puis se jette dans la mêlée, les yeux révulsés. Ses lames ne s\'arrêtent que lorsqu\'il tombe ou que plus rien ne bouge autour de lui. Même ses frères gardent leurs distances quand il commence à prier.',
    effect: 'ATK 19 · DEF 3 · VIE 3',
  },
  [TroopCode.CINDER_TITAN]: {
    name: 'Titan de cendre',
    plural: 'titans de cendre',
    description: 'Un colosse de braises mortes et de ferraille fondue, dont le corps de charbon est zébré de fissures d\'un rouge sourd. Il avance comme une chute lente, chaque pas un effondrement, et la chaleur qui s\'en dégage fait onduler l\'air autour de lui. Les murs ne s\'écroulent pas sous ses coups : ils fondent. Les prêtres de la Liturgie l\'appellent le dernier souffle des grands incendies, et s\'agenouillent quand il passe.',
    effect: 'ATK 9 · DEF 18 · VIE 20',
  },
  [TroopCode.DRIFTING_SPORE]: {
    name: 'Spore errante',
    plural: 'spores errantes',
    description: 'Une cosse de spores grande comme un homme, qui dérive au gré du vent chaud au-dessus des ruines. Sous elle traînent de longs filaments sensibles et, le long de son chapeau, des lamelles pareilles à des yeux observent le sol. Elle ne se presse pas : elle va où le vent la porte, et le vent finit toujours par passer partout. Ce qu\'elle voit, la colonie le sait bientôt, sans qu\'un seul mot soit prononcé.',
    effect: 'Éclaireur de la Symbiose.',
  },
  [TroopCode.SEED_BEARER]: {
    name: 'Porte-germe',
    plural: 'porte-germes',
    description: 'Encapuchonné dans une vieille combinaison de travail délavée, le porte-germe marche courbé sous un harnais où luit un bulbe de mycélium gros comme une jarre. Derrière lui, de fines racines et des filaments traînent sur le sol et marquent son chemin. Là où il s\'arrêtera, il enfouira le bulbe, et la colonie poussera autour, lentement, avec la patience de la Symbiose. On ne fonde pas une ville, disent-ils : on la plante.',
    effect: 'Permet de coloniser un emplacement en créant une nouvelle ville.',
  },
  [TroopCode.MYCELIAL_PORTER]: {
    name: 'Portefaix mycélien',
    plural: 'portefaix mycéliens',
    description: 'Une bête de somme fongique aux larges pieds rembourrés, qui avance d\'un pas lent sans jamais sembler se fatiguer. Les ballots et les caisses qu\'on lui confie finissent pris dans le mycélium de son dos, comme si elle les y avait fait pousser. Elle est douce, presque timide, et s\'arrête volontiers pour qu\'un enfant lui gratte le flanc. Chez la Symbiose, on ne la mène pas : on chemine avec elle.',
    effect: '',
  },
  [TroopCode.SYMBIONT_GROWER]: {
    name: 'Cultivateur symbiote',
    plural: 'cultivateurs symbiotes',
    description: 'De petits champignons poussent sur ses épaules et le long de ses avant-bras ; il les cueille un à un, avec soin, pour les déposer dans un panier tressé. Le cultivateur symbiote ne force rien : il se repose à l\'ombre, boit beaucoup et laisse le mycélium faire son œuvre à même sa peau. Chez lui, la récolte ne s\'arrête jamais vraiment, même pendant son sommeil. Il dit que ce n\'est pas lui qui porte les champignons, mais eux qui le portent.',
    effect: 'Récolte des champignons.',
  },
  [TroopCode.DECOMPOSER]: {
    name: 'Décomposeur',
    plural: 'décomposeurs',
    description: 'Une créature trapue qui mâchonne une vieille caisse en plastique de ses mandibules patientes. Son ventre translucide laisse voir des paillettes colorées qui se dissolvent lentement en fils blancs. Là où le monde d\'avant a laissé ses déchets qui ne pourrissent jamais, le décomposeur passe et rend à la colonie une matière propre, presque tiède. La Symbiose a toujours manqué de plastique ; lui n\'a jamais fini de manger.',
    effect: 'Récolte du plastique.',
  },
  [TroopCode.ROOT_WARDEN]: {
    name: 'Garde-racine',
    plural: 'gardes-racines',
    description: 'Ses pieds ne touchent pas le sol : ils y plongent. Le garde-racine s\'enracine là où on lui demande de tenir, et ses racines s\'enfoncent dans la terre sèche jusqu\'à ce que plus rien ne puisse le déplacer. Son armure a l\'aspect et le grain de l\'écorce, son bouclier est tressé de racines et de mycélium. Les assaillants frappent, reculent, frappent encore, et le trouvent toujours là, immobile, respirant lentement.',
    effect: 'ATK 9 · DEF 10 · VIE 12',
  },
  [TroopCode.SPORE_SWARM]: {
    name: 'Essaim de spores',
    plural: 'essaims de spores',
    description: 'Un nuage de spores qui chasse comme un prédateur : il se resserre, s\'allonge, prend la forme d\'une tête qui fond sur sa proie. Il traverse les ruines plus vite que le vent qui l\'a fait naître, en laissant derrière lui de longues traînées dorées. Ce qu\'il touche suffoque et se débat, aveuglé. Puis le nuage se défait, se disperse, et il ne reste qu\'une poussière fine qui retombe doucement sur les morts et les vivants.',
    effect: 'ATK 14 · DEF 3 · VIE 4',
  },
  [TroopCode.FUNGAL_COLOSSUS]: {
    name: 'Colosse fongique',
    plural: 'colosses fongiques',
    description: 'Une masse de mycélium haute comme une tour, hérissée de chapeaux et de fructifications le long de l\'échine. Elle ne frappe pas les murailles : elle s\'appuie dessus, de tout son poids, jusqu\'à ce que la ferraille ploie et s\'effondre dans un grondement. Ses pas laissent dans la poussière des empreintes où, quelques jours plus tard, poussent des champignons. Même la guerre, chez la Symbiose, finit par devenir un jardin.',
    effect: 'ATK 10 · DEF 12 · VIE 13',
  },
  [TroopCode.TOXIC_HOWLER]: {
    name: 'Hurleur toxique',
    plural: 'hurleurs toxiques',
    description: 'Sa gorge se gonfle de sacs vocaux translucides où bouillonne une brume jaune-vert. Quand il ouvre la gueule, le hurleur crache un nuage de toxines qui fige les muscles et coupe le souffle de quiconque le respire. Les assaillants tombent à genoux sans une blessure, les yeux grands ouverts. Le cri qui accompagne le nuage, disent les rescapés, est presque pire que le poison.',
    effect: 'ATK 11 · DEF 5 · VIE 5',
  },
  [TroopCode.SENTINEL]: {
    name: 'Vigie',
    plural: 'vigies',
    description: 'Perchée au sommet d\'une tour en ruine, casque balistique sur la tête et jumelles levées, la vigie ne quitte pas l\'horizon des yeux. Une radio à antenne fouet pend à son dos, son long poncho claque dans le vent brûlant. Elle note tout dans un carnet réglementaire : l\'heure, la direction, le nombre, la poussière soulevée. Dans l\'Ordre, on dit qu\'aucun mur n\'est tombé tant que la vigie avait encore la voix pour crier.',
    effect: 'Éclaireur de l\'Ordre du Bastion.',
  },
  [TroopCode.FIELD_ENGINEER]: {
    name: 'Ingénieur de campagne',
    plural: 'ingénieurs de campagne',
    description: 'Un théodolite sur son trépied, une botte de piquets sur l\'épaule et des plans roulés sous le bras, l\'ingénieur arpente la terre craquelée en quête du meilleur angle de tir. Il trace au cordeau les fondations du futur bastion, la ligne des murs avant celle des maisons. Rien n\'est laissé au hasard : l\'eau, la pente, les vents dominants, les approches. Pour l\'Ordre, une ville commence par une enceinte, et une enceinte par quelqu\'un qui sait mesurer.',
    effect: 'Permet de coloniser un emplacement en créant une nouvelle ville.',
  },
  [TroopCode.SUPPLY_TRUCK]: {
    name: 'Camion de ravitaillement',
    plural: 'camions de ravitaillement',
    description: 'Un vieux camion militaire blindé, rafistolé de plaques rivetées et de pneus de tous les âges, une bâche de toile tendue sur sa benne. Des jerricans sont sanglés le long de ses flancs, et son moteur tousse à chaque démarrage comme s\'il protestait. Il suit les colonnes de l\'Ordre depuis des décennies et n\'en a jamais manqué une. Ses chauffeurs le bichonnent comme une relique et le saluent parfois, en fin de route.',
    effect: '',
  },
  [TroopCode.QUARTERMASTER]: {
    name: 'Intendant',
    plural: 'intendants',
    description: 'Lunettes sur le nez, manches retroussées et planchette à la main, l\'intendant compte les caisses de rations et inspecte les champignonnières du bunker. Chaque sac est pesé, chaque récolte inscrite au registre, chaque écart signalé par écrit. Rien ne se perd sous sa garde, et rien ne sort sans tampon. Les soldats de l\'Ordre se moquent de sa minutie ; aucun n\'a jamais eu faim sous sa responsabilité.',
    effect: 'Récolte des champignons.',
  },
  [TroopCode.SCRAPPER]: {
    name: 'Ferrailleur',
    plural: 'ferrailleurs',
    description: 'Masque de soudeur rabattu, chalumeau à la main, le ferrailleur découpe la carcasse d\'une voiture d\'avant l\'Effondrement dans une pluie d\'étincelles. Derrière lui s\'entassent les morceaux récupérés : tôles, pare-chocs, tableaux de bord dont il tirera le plastique. Il travaille avec méthode, de l\'avant vers l\'arrière, en suivant un ordre de démontage appris par cœur. L\'Ordre ne gaspille rien de ce que l\'ancien monde a laissé sur ses routes.',
    effect: 'Récolte du plastique.',
  },
  [TroopCode.GRENADIER]: {
    name: 'Grenadier',
    plural: 'grenadiers',
    description: 'Casque balistique arrondi, gilet de plaques épais comme une porte, bandoulière de grenades en travers de la poitrine : le grenadier est lent, lourd et parfaitement inébranlable. Il prend position, plante ses bottes dans les gravats et n\'en bouge plus. Toute sa doctrine tient en un mot qu\'il répète en silence à chaque assaut : tenir. Les murs du Bastion, dit-on, sont faits de béton et de grenadiers.',
    effect: 'ATK 13 · DEF 16 · VIE 18',
  },
  [TroopCode.DRAGOON]: {
    name: 'Dragon mécanisé',
    plural: 'dragons mécanisés',
    description: 'Un quad tout-terrain blindé, une mitrailleuse montée sur l\'arceau, un pilote casqué aux lunettes couvertes de poussière : le dragon mécanisé fonce à travers les terres désolées en soulevant une traînée interminable. Il frappe le flanc des colonnes ennemies, tire en passant et disparaît avant la riposte. C\'est l\'unité la plus rapide de l\'Ordre, la seule à qui l\'on pardonne d\'arriver en avance.',
    effect: 'ATK 22 · DEF 5 · VIE 6',
  },
  [TroopCode.SIEGE_TANK]: {
    name: 'Char de siège',
    plural: 'chars de siège',
    description: 'Un char de combat d\'avant l\'Effondrement, restauré pièce par pièce au fil des décennies : plaques dépareillées, blindage à lattes, tourelle anguleuse soudée et ressoudée. Son long canon se lève lentement, ses chenilles broient les gravats dans un fracas de ferraille. L\'équipage connaît l\'histoire de chaque boulon et le nom de chaque mécanicien qui l\'a réparé. Quand le char de siège s\'avance, les remparts ennemis savent qu\'ils ne verront pas le soir.',
    effect: 'ATK 14 · DEF 18 · VIE 19',
  },
  [TroopCode.MOBILE_MORTAR]: {
    name: 'Mortier mobile',
    plural: 'mortiers mobiles',
    description: 'Un lourd mortier tracté et son équipe, rodée à chaque geste : l\'un charge l\'obus, l\'autre règle la hausse, le troisième se bouche les oreilles. Le départ du coup secoue le sol et soulève la poussière tout autour. Les obus tombent sur les lignes adverses avec une violence dévastatrice, mais l\'équipe n\'a rien pour se protéger si l\'ennemi arrive au contact. C\'est pourquoi l\'Ordre ne la laisse jamais seule.',
    effect: 'ATK 17 · DEF 7 · VIE 7',
  },
  // Guild exclusives (slice 056): neutral names; catalogues show the viewer's faction name from `guild`.
  [TroopCode.BUILDERS_ENGINEER]: {
    name: 'Ingénieur de chantier',
    plural: 'ingénieurs de chantier',
    description: 'Il arrive avec son coffre d’outils sur l’épaule et ses gants usés jusqu’à la trame, et repart quand le dernier étai est posé. Ingénieur de chantier, tisseur de charpentes ou sapeur casqué de blanc, il porte un nom différent selon les villes, mais toujours le même regard qui jauge une poutre avant même de la toucher. Les chefs de chantier l’accueillent comme une bénédiction. Là où il passe, les murs montent plus vite et tombent moins souvent.',
    effect: 'En soutien dans une ville, accélère sa file de construction de 5 % par ingénieur (plafond 50 %)',
  },
  [TroopCode.MERCHANTS_CARAVAN]: {
    name: 'Caravane blindée',
    plural: 'caravanes blindées',
    description: 'Trois remorques sous une coque épaisse, tirées au pas d’un bout à l’autre des terres désolées. La caravane ne se presse jamais, ne s’arrête pour personne et ne tire sur personne. Depuis les crêtes, les pillards la regardent passer, font leurs calculs et la laissent presque toujours filer. Ce qu’elle transporte vaut une fortune, mais l’ouvrir avant l’arrivée coûte bien plus cher encore.',
    effect: 'Transporte 30 000 · DEF 30 · vitesse 0,75 · transports et livraisons seulement, n’attaque jamais',
  },
  [TroopCode.HAULERS_MEGAHAULER]: {
    name: 'Mégaporteur',
    plural: 'mégaporteurs',
    description: 'Un châssis de convoi rallongé deux fois, un tracteur qui tire tout un train de plateaux, ou une bête de somme nourrie trois saisons durant : partout, le mégaporteur est ce qu’on a fait de plus grand pour porter. Il rampe sous sa charge, lentement, en creusant derrière lui des ornières profondes. Les convoyeurs disent qu’un seul de ses voyages nourrit un quartier entier. Il ne passe pas sous les vieux ponts : il passe à côté.',
    effect: 'Transporte 50 000 · DEF 12 · vitesse 0,6',
  },
  [TroopCode.ARMY_ELITE]: {
    name: 'Garde d’élite',
    plural: 'gardes d’élite',
    description: 'Les meilleurs combattants, triés sur trois campagnes et marqués par chacune d’elles. Leur équipement porte les cicatrices de batailles dont on ne parle plus qu’à voix basse : réparé, renforcé, jamais remplacé. Ils ne crient pas, ne courent pas, et ne cèdent pas un pas qu’on ne leur ait ordonné de céder. Quand la garde d’élite entre en ligne, les recrues se taisent et redressent les épaules.',
    effect: 'ATK 14 · DEF 17 · VIE 20',
  },
  [TroopCode.ARMY_BREACHER]: {
    name: 'Brise-murs',
    plural: 'brise-murs',
    description: 'Un bélier massif sur chenilles, une masse de siège montée sur affût ou un tronc vivant porté à bras : chaque peuple a sa manière d’ouvrir un mur. Le brise-murs avance sous les tirs, cale son poids contre la muraille et frappe, encore et encore, jusqu’à ce que la pierre cède. Le bruit se répercute dans toute la ville assiégée, comme un cœur qui bat trop fort. Après son passage, il ne reste qu’une brèche et de la poussière.',
    effect: 'ATK 10 · DEF 5 · VIE 8 · dégâts doublés contre les défenses',
  },
  [TroopCode.DIGGERS_DIGGER]: {
    name: 'Fouilleur',
    plural: 'fouilleurs',
    description: 'Pelle pliante à la ceinture, lampe frontale sur le crâne et carnet de croquis taché de terre, le fouilleur sort des tranchées les bras chargés de trouvailles. Il sait où creuser, à quelle profondeur, et surtout quand s’arrêter avant qu’une galerie ne s’effondre. Chaque objet est dessiné, daté et emballé avec soin. Là où les autres ne voient que des ruines, lui voit des étagères qu’il reste à vider.',
    effect: 'Transporte 2 000 · une visite de plus d’un site public et +25 % de butin en expédition',
  },
  [TroopCode.SHADOWS_SHADE]: {
    name: 'Ombre',
    plural: 'ombres',
    description: 'Une silhouette qu’on croit avoir vue au marché, une capuche dans la foule, un visage que personne ne saurait décrire après coup. L’ombre ne laisse ni trace, ni nom, ni souvenir précis. Elle écoute les conversations des marchands, compte les sentinelles, apprend par cœur l’heure des relèves. Quand on comprend enfin qu’elle était là, elle est déjà loin, et tout ce qu’elle savait avec elle.',
    effect: 'Compte pour 3 éclaireurs en espionnage ; seules, échappent à la Détection en dessous du niveau 5',
  },
  [TroopCode.SHADOWS_SCAVENGER]: {
    name: 'Charognard',
    plural: 'charognards',
    description: 'Un transporteur sans insigne, aux bennes renforcées de tôles épaisses, qui arrive sur les champs de bataille quand la fumée retombe à peine. Son équipage ne pose pas de questions : il ramasse, découpe, charge, et repart avant que quiconque ne vienne réclamer. Les épaves ont toujours un propriétaire, disent-ils, et c’est celui qui les emporte. On le voit rarement deux fois au même endroit.',
    effect: 'Transporte 8 000 · capacité doublée sur « Récupérer » · voit les épaves des cases traversées',
  },
}
