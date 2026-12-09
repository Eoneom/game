import { DefenseCode } from '@eoneom/api-client'

/** `plural`: lowercase, for counted copy « 12 tourelles » (slice 078). */
export const DefenseTranslations: Record<DefenseCode, { name: string, plural: string, description: string, effect: string }> = {
  [DefenseCode.RAMPART]: {
    name: 'Rempart',
    plural: 'remparts',
    description: 'Des blocs de béton arrachés aux échangeurs et aux parkings, empilés à la grue et sanglés d\'acier soudé. Rien de glorieux : c\'est laid, gris, strié de rouille qui coule comme des larmes. Mais l\'ennemi doit passer à travers, et tant qu\'il cogne contre le rempart, il ne cogne pas contre les maisons. Les enfants de la ville y gravent leurs noms au clou, et les anciens les laissent faire.',
    effect: 'Aucune attaque. Beaucoup de vie : encaisse les pertes en premier.',
  },
  [DefenseCode.TURRET]: {
    name: 'Tourelle',
    plural: 'tourelles',
    description: 'Une arme lourde montée sur pivot derrière un bouclier d\'acier, au sommet du mur, son ruban de munitions avalé par une trappe qui descend jusqu\'aux réserves. Le servant la fait tourner à la manivelle et connaît chaque grincement du mécanisme. Même quand la garnison est partie au loin, la tourelle reste là, à veiller sur les toits. Ses tirs résonnent longtemps entre les ruines, et les pillards ont appris à reconnaître sa voix.',
    effect: 'Défense armée : maintient la ville au combat même sans troupes.',
  },
  [DefenseCode.MINEFIELD]: {
    name: 'Champ de mines',
    plural: 'champs de mines',
    description: 'Une bande de terre retournée devant les murs, des piquets d\'avertissement penchés et un fil tendu qui accroche la lumière du soir. Les charges ont été enfouies à la main, une à une, par des sapeurs qui retenaient leur souffle. Elles n\'éclatent qu\'une fois ; après, il faut tout recommencer, à genoux dans la poussière. Personne en ville ne s\'approche de cette bande de terre, pas même les chiens errants.',
    effect: 'Frappe uniquement au premier tour, puis est consommé. Ne peut pas être ciblé.',
  },
  [DefenseCode.PLASMA_BATTERY]: {
    name: 'Batterie plasma',
    plural: 'batteries plasma',
    description: 'Un canon massif relié à l\'inducteur central par un faisceau de câbles gros comme des bras. Quand il se charge, ses bobines s\'illuminent de violet et tout le quartier sent ses dents vibrer. Son tir déchire l\'air d\'un éclair qui laisse des taches dans les yeux pendant de longues minutes. Il est dévastateur tant que le plasma coule ; le jour où les réserves s\'épuisent, il redevient un tas de métal muet.',
    effect: 'Défense armée. Chaque tir coûte 5 plasma au stock de la ville par tour.',
  },
  [DefenseCode.SHIELD_GENERATOR]: {
    name: 'Générateur de bouclier',
    plural: 'générateurs de bouclier',
    description: 'De hauts pylônes émetteurs se dressent entre les toits et tendent au-dessus de la ville un dôme presque invisible, qui ne se trahit qu\'en scintillant sous la poussière. Quand un obus le frappe, il éclate en gerbe de lumière bien avant d\'atteindre les tuiles. Le champ ne pare pas tout, mais il dévie assez de coups pour que les murs tiennent. Les habitants ont fini par trouver son bourdonnement rassurant, comme une berceuse.',
    effect: 'Chaque générateur réduit l\'attaque ennemie de 2 %, jusqu\'à 30 %.',
  },
  [DefenseCode.MYCELIUM_WALL]: {
    name: 'Mur de mycélium',
    plural: 'murs de mycélium',
    description: 'Un rempart vivant de filaments entrelacés, épais comme un tronc, couronné de chapeaux pâles qui frémissent au vent. Là où une lame l\'a tranché, de fins fils blancs reviennent déjà, patiemment, combler la plaie. Les colons de la Symbiose le nourrissent de compost et lui parlent en passant, comme à un voisin. L\'ennemi le croit mort à chaque assaut ; le lendemain, il a repoussé.',
    effect: 'Aucune attaque. Encaisse les pertes en premier. Si la ville tient, 30 % des murs détruits repoussent.',
  },
  [DefenseCode.SPORE_CLOUD]: {
    name: 'Nuage de spores',
    plural: 'nuages de spores',
    description: 'Des évents fongiques alignés le long des murs exhalent une brume jaune et lourde, qui monte lentement et s\'étale sur les abords. Ceux qui s\'y aventurent toussent, pleurent, perdent leurs repères, et leurs tirs se dispersent au hasard dans le brouillard. Pour les colons de la Symbiose, ce n\'est qu\'un souffle familier, une odeur de sous-bois après la pluie. Pour les autres, c\'est la ville entière qui respire contre eux.',
    effect: 'Défense armée. Chaque nuage réduit l\'attaque ennemie de 1 %, jusqu\'à 15 % (40 % au total avec les boucliers).',
  },
  [DefenseCode.FIELD_ARTILLERY]: {
    name: 'Artillerie de position',
    plural: 'pièces d\'artillerie de position',
    description: 'Des pièces lourdes d\'avant l\'Effondrement, retranchées derrière des sacs de sable et des blocs de béton, chacune entretenue comme une relique par son équipage. Devant elles, des piquets de distance marquent chaque approche, réglée d\'avance et notée au registre. Quand l\'ennemi entre dans la zone, la première salve tombe juste, et la deuxième ne laisse rien debout. L\'Ordre le répète : un assaut se brise avant d\'atteindre le mur, ou il ne se brise pas.',
    effect: 'Défense armée. Brise les assauts : l\'essentiel de ses dégâts tombe aux tours 1 et 2.',
  },
  [DefenseCode.BARBED_WIRE]: {
    name: 'Barbelés',
    plural: 'barbelés',
    description: 'Des rouleaux de fil barbelé déroulés sur des piquets de fer, en lignes doubles et triples devant les murs. Le vent y accroche des sacs, des chiffons, parfois un lambeau d\'uniforme que l\'on ne retire pas, pour l\'exemple. Rien ne ralentit un assaut comme un homme obligé de regarder où il pose les pieds. Les soldats de l\'Ordre retendent chaque rouleau au matin, avec la minutie de ceux qui savent que tout se joue dans les premiers instants.',
    effect: 'Aucune attaque. Tombe en premier. Chaque rouleau réduit l\'attaque ennemie de 1 % au tour 1 (jusqu\'à 10 %) et de 0,5 % au tour 2 (jusqu\'à 5 %), dans la limite de 40 % au total avec boucliers et spores.',
  },
  [DefenseCode.RAILGUN]: {
    name: 'Canon électromagnétique',
    plural: 'canons électromagnétiques',
    description: 'Un long rail d\'accélération dans un carénage de composite couleur sable, posé sur le rempart comme une épine dorsale. Des conduits bioluminescents, d\'un turquoise laiteux, le relient à l\'inducteur central et pulsent doucement quand il se charge. Son projectile ne siffle pas : il claque, et le blindage d\'un engin de siège s\'ouvre comme une boîte de conserve. La Confédération l\'entretient avec soin, et l\'on n\'y trouverait pas une trace de rouille.',
    effect: 'Défense armée. Anti-siège : son attaque double à chaque tour où l\'assaillant mène un assaut de siège ou aligne au moins 50 % de son attaque en machines de guerre.',
  },
  [DefenseCode.HOLO_DECOY]: {
    name: 'Leurres holographiques',
    plural: 'leurres holographiques',
    description: 'Le long du chemin de ronde, des projecteurs lisses peuplent les remparts de soldats translucides, d\'une lueur turquoise, qui épaulent, visent et se relèvent sans jamais tomber. Vus de loin, ils sont des dizaines. L\'ennemi gaspille ses premières salves sur ces ombres pendant que les vrais défenseurs restent à couvert. La Confédération y voit une vieille règle de survie : mieux vaut tromper que saigner.',
    effect: 'Aucune attaque ni vie. Aux tours 1 et 2, chaque leurre absorbe une perte, dans la limite de 30 % des pertes de la ville. Les leurres restants s\'éteignent après le tour 2 : à reconstruire après chaque bataille.',
  },
  // Guild exclusives (slice 056): neutral names; catalogues show the viewer's faction name from `guild`.
  [DefenseCode.WARDENS_BULWARK]: {
    name: 'Bastion mobile',
    plural: 'bastions mobiles',
    description: 'Une section de muraille montée sur vérins, que l’on pousse en grinçant devant la brèche du moment. Qu’elle soit de polymère, d’écorce vivante ou de plaques rivetées, elle n’a qu’un rôle : prendre les coups destinés aux autres. Ses gardiens la déplacent sous le feu, l’épaule contre la paroi, en comptant à voix haute pour garder le rythme. On ne la répare jamais à l’identique : chaque cicatrice y reste, comme une médaille.',
    effect: 'Vie 200 · tant qu’il en reste un, absorbe 10 % des dégâts visant les autres défenses',
  },
  [DefenseCode.WARDENS_HEAVY_TURRET]: {
    name: 'Tourelle lourde',
    plural: 'tourelles lourdes',
    description: 'Un affût énorme, gourmand en énergie, servi par quatre gardes qui ne se parlent que par gestes tant le vacarme est grand. À chaque tir, les vitres de la ville tremblent et la poussière tombe des poutres. On l’alimente sans relâche, caisse après caisse, comme on nourrit un feu qui ne doit pas mourir. Les assaillants qui l’ont entendue une fois savent qu’il vaut mieux attaquer ailleurs.',
    effect: 'Attaque 140 · vie 40',
  },
}

/** Per-round attack profile of a defense (slice 037), e.g. "60 / 50 / 25 / 20 / 20"; null for a flat attack. */
export const formatAttackByRound = (attack_by_round?: number[]): string | null =>
  attack_by_round && attack_by_round.length > 0 ? attack_by_round.join(' / ') : null
