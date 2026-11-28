import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { GuildCode } from '#core/guild/constant/code'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import type { GuildFactionContent } from '#content/guilds/schema'

/** La Confédération (slice 056 §2): civil heirs of the evacuation convoys, polymère vivant, plain titles. */
export const CONFEDERATION_GUILDS: GuildFactionContent = {
  faction_code: FactionCode.THE_CONFEDERATION,
  guilds: {
    [GuildCode.BUILDERS]: {
      name: 'Corps des Bâtisseurs',
      description: 'On les reconnaît à leurs gants de polymère usés jusqu’à la trame. Là où le Corps passe, une ville gagne un étage.',
    },
    [GuildCode.SCHOLARS]: {
      name: 'Cercle des Savants',
      description: 'Ils recopient tout ce qu’ils trouvent, deux fois, et rangent la seconde copie ailleurs. Une habitude prise aux convois.',
    },
    [GuildCode.MERCHANTS]: {
      name: 'Ligue des Marchands',
      description: 'La Ligue tient ses comptes en eau pure et sa parole à la goutte près. Ses caravanes ne se pressent jamais et arrivent toujours.',
    },
    [GuildCode.HAULERS]: {
      name: 'Compagnie des Convoyeurs',
      description: 'Les plus anciens chauffeurs de la Coopérative ont fondé la Compagnie. Ils connaissent chaque pont encore debout.',
    },
    [GuildCode.ARMY]: {
      name: 'Légion Franche',
      description: 'Volontaires, payés à la mission, fiers de ne prêter serment qu’à la Confédération. La Légion frappe vite et rentre compter ses morts.',
    },
    [GuildCode.WARDENS]: {
      name: 'Garde des Remparts',
      description: 'Ils dorment au pied des murs qu’ils ont coulés eux-mêmes. Une ville gardée par eux se prend à l’usure, jamais par surprise.',
    },
    [GuildCode.DIGGERS]: {
      name: 'Société des Fouilleurs',
      description: 'La Société achète les cartes, les carnets et les rumeurs. Elle revend parfois ce qu’elle trouve, jamais ce qu’elle comprend.',
    },
    [GuildCode.SHADOWS]: {
      name: 'Les Ombres',
      description: 'Personne n’admet en faire partie. Leurs rapports arrivent pliés en quatre, sans signature, et ils sont toujours justes.',
    },
  },
  exclusives: {
    [BuildingCode.BUILDERS_WORKSHOP]: {
      name: 'Atelier d’architecture',
      description: 'Des tables à dessin, des maquettes en polymère et une règle affichée au mur : « On ne démolit rien qui tient encore. »',
    },
    [TroopCode.BUILDERS_ENGINEER]: {
      name: 'Ingénieur de chantier',
      description: 'Il arrive avec son coffre d’outils et repart quand le dernier étai est posé. On le prête volontiers aux voisins.',
    },
    [TechnologyCode.BUILDERS_PREFAB]: {
      name: 'Préfabrication',
      description: 'Des panneaux moulés d’avance, numérotés, qui s’emboîtent sans plan. Le chantier commence avant même le chantier.',
    },
    [BuildingCode.SCHOLARS_LIBRARY]: {
      name: 'Bibliothèque',
      description: 'Rayonnages de polymère, lampes basses et un registre où chaque emprunt est daté. Le silence y est une consigne de sécurité.',
    },
    [TechnologyCode.SCHOLARS_REVERSE]: {
      name: 'Rétro-ingénierie',
      description: 'Démonter un prototype sans le tuer, noter chaque vis, deviner l’intention de ceux qui l’ont fait.',
    },
    [TechnologyCode.SCHOLARS_METHOD]: {
      name: 'Méthode',
      description: 'Un tableau, des colonnes, une équipe par colonne. Le Cercle mène plusieurs études de front sans les mélanger.',
    },
    [BuildingCode.MERCHANTS_HOUSE]: {
      name: 'Maison de négoce',
      description: 'Une balance, un comptoir et un livre de cours tenu à jour. On y entre avec du plastique, on en ressort avec ce qu’il fallait.',
    },
    [TroopCode.MERCHANTS_CARAVAN]: {
      name: 'Caravane blindée',
      description: 'Trois remorques sous coque épaisse, tirées au pas. Les pillards la regardent passer et calculent qu’elle ne vaut pas le risque.',
    },
    [TroopCode.HAULERS_MEGAHAULER]: {
      name: 'Mégaporteur',
      description: 'Un châssis de convoi d’évacuation, rallongé deux fois. Il avance lentement et ne laisse jamais rien derrière lui.',
    },
    [BuildingCode.HAULERS_RELAY]: {
      name: 'Relais routier',
      description: 'Un abri, une citerne, un tableau des routes praticables. Les convois s’y arrêtent dix minutes et repartent plus vite.',
    },
    [TroopCode.ARMY_ELITE]: {
      name: 'Garde d’élite',
      description: 'Les meilleurs légionnaires, triés sur trois campagnes. Leur armure de polymère porte les marques de chacune.',
    },
    [TroopCode.ARMY_BREACHER]: {
      name: 'Brise-murs',
      description: 'Un bélier hydraulique sur chenilles et son équipage. Contre un rempart, il insiste ; contre des fusils, il recule.',
    },
    [BuildingCode.ARMY_BARRACKS]: {
      name: 'Caserne d’élite',
      description: 'Des dortoirs propres, un terrain d’exercice et des instructeurs qui ne haussent jamais la voix.',
    },
    [DefenseCode.WARDENS_BULWARK]: {
      name: 'Bastion mobile',
      description: 'Une muraille sur vérins que la Garde déplace devant la brèche du moment. Elle encaisse à la place des autres.',
    },
    [DefenseCode.WARDENS_HEAVY_TURRET]: {
      name: 'Tourelle lourde',
      description: 'Un affût gourmand en énergie, servi par quatre gardes. Quand elle tire, les vitres de la ville tremblent.',
    },
    [BuildingCode.WARDENS_REPAIR]: {
      name: 'Atelier de réparation',
      description: 'Pièces de rechange classées par calibre et soudeurs de garde. Après l’assaut, ils sortent avant la fumée.',
    },
    [TroopCode.DIGGERS_DIGGER]: {
      name: 'Fouilleur',
      description: 'Pelle pliante, lampe frontale et carnet de croquis. Il remonte toujours avec un peu plus que prévu.',
    },
    [BuildingCode.DIGGERS_MAPPER]: {
      name: 'Cartothèque',
      description: 'Des tiroirs de cartes anciennes, recalées sur les relevés des éclaireurs. Les blancs de la carte y ont leur propre fichier.',
    },
    [TechnologyCode.DIGGERS_STRATIGRAPHY]: {
      name: 'Stratigraphie',
      description: 'Lire le sol couche par couche : ici les cendres, là le béton, plus bas les papiers d’avant.',
    },
    [TroopCode.SHADOWS_SHADE]: {
      name: 'Ombre',
      description: 'Une silhouette qu’on croit avoir vue au marché. Elle voit pour trois et ne laisse aucune trace sur les capteurs ordinaires.',
    },
    [TroopCode.SHADOWS_SCAVENGER]: {
      name: 'Charognard',
      description: 'Un transporteur sans insigne, aux bennes renforcées. Il arrive après les batailles et repart chargé.',
    },
    [BuildingCode.SHADOWS_DEN]: {
      name: 'Repaire',
      description: 'Une cave sans adresse, des leurres et de faux plans laissés en évidence. Les espions adverses s’y égarent.',
    },
  },
}
