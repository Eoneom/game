import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { GuildCode } from '#core/guild/constant/code'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import type { GuildFactionContent } from '#content/guilds/schema'

/** L'Ordre du Bastion (slice 056 §2): heirs of the Protocole Rempart, ranks, rules and registers. */
export const BASTION_GUILDS: GuildFactionContent = {
  faction_code: FactionCode.THE_BASTION_ORDER,
  guilds: {
    [GuildCode.BUILDERS]: {
      name: 'Maîtres d’Œuvre du Bastion',
      description: 'Chaque pierre posée est inscrite au registre, avec le nom de celui qui l’a posée. Les Maîtres d’Œuvre relisent tout.',
    },
    [GuildCode.SCHOLARS]: {
      name: 'Archivistes de l’Ordre',
      description: 'Ils gardent les classeurs du Protocole et en écrivent la suite. Un savoir non archivé, disent-ils, est un savoir perdu.',
    },
    [GuildCode.MERCHANTS]: {
      name: 'Intendance du Bastion',
      description: 'L’Intendance nourrit, équipe et paie. Ses bons de livraison portent trois tampons et ne sont jamais contestés.',
    },
    [GuildCode.HAULERS]: {
      name: 'Train des Équipages',
      description: 'Colonnes de véhicules au pas réglementaire, relèves à l’heure. Le Train arrive quand il a dit qu’il arriverait.',
    },
    [GuildCode.ARMY]: {
      name: 'Chevaliers de la Brèche',
      description: 'Ils prêtent serment devant la première brèche du Rempart. Leur devoir est d’en ouvrir d’autres, ailleurs.',
    },
    [GuildCode.WARDENS]: {
      name: 'Frères du Mur',
      description: 'Ils montent la garde par tiers, jour et nuit, depuis toujours. Le mur, pour eux, n’est pas un ouvrage : c’est un vœu.',
    },
    [GuildCode.DIGGERS]: {
      name: 'Ordre des Reliquaires',
      description: 'Ils recherchent les objets du Protocole et de ses temps, les inventorient et les mettent sous scellés.',
    },
    [GuildCode.SHADOWS]: {
      name: 'Les Inquisiteurs Gris',
      description: 'Manteaux gris, carnets gris, questions précises. Ils savent déjà la réponse avant de la poser.',
    },
  },
  exclusives: {
    [BuildingCode.BUILDERS_WORKSHOP]: {
      name: 'Bureau des Plans',
      description: 'Des plans visés, contresignés et classés par ville. Le Bureau autorise ce qu’aucun règlement n’avait prévu.',
    },
    [TroopCode.BUILDERS_ENGINEER]: {
      name: 'Sapeur du génie',
      description: 'Casque blanc et ordre de mission en poche. Détaché auprès d’une ville alliée, il y fait avancer chaque chantier.',
    },
    [TechnologyCode.BUILDERS_PREFAB]: {
      name: 'Modules réglementaires',
      description: 'Éléments au gabarit unique, interchangeables d’une ville à l’autre. Le règlement prévoit même la couleur.',
    },
    [BuildingCode.SCHOLARS_LIBRARY]: {
      name: 'Archives scellées',
      description: 'Des salles fermées à clé, des registres sous verre. On y consulte debout, sous l’œil d’un archiviste.',
    },
    [TechnologyCode.SCHOLARS_REVERSE]: {
      name: 'Démontage raisonné',
      description: 'Un protocole en quarante étapes pour ouvrir un prototype sans le détruire. Chaque étape est signée.',
    },
    [TechnologyCode.SCHOLARS_METHOD]: {
      name: 'Règle de l’étude',
      description: 'Une étude par bureau, un bureau par archiviste. La Règle permet de tenir plusieurs dossiers ouverts.',
    },
    [BuildingCode.MERCHANTS_HOUSE]: {
      name: 'Magasin général',
      description: 'Le magasin échange selon un barème affiché au mur, révisé chaque matin par l’Intendant.',
    },
    [TroopCode.MERCHANTS_CARAVAN]: {
      name: 'Fourgon de l’Intendance',
      description: 'Blindé, escorté, plombé au départ. Personne n’ouvre un fourgon de l’Intendance avant son arrivée.',
    },
    [TroopCode.HAULERS_MEGAHAULER]: {
      name: 'Tracteur d’équipage',
      description: 'Un tracteur d’artillerie reconverti, qui tire des plateaux entiers. Il consomme beaucoup et ne tombe jamais en panne.',
    },
    [BuildingCode.HAULERS_RELAY]: {
      name: 'Poste d’étape',
      description: 'Un poste de garde, un parc à véhicules et un tableau des horaires. Le Train y relève ses équipages.',
    },
    [TroopCode.ARMY_ELITE]: {
      name: 'Chevalier de la Brèche',
      description: 'Armure lourde, bouclier frappé du Rempart. Il avance au pas et ne recule que sur ordre écrit.',
    },
    [TroopCode.ARMY_BREACHER]: {
      name: 'Masse de la Brèche',
      description: 'Une masse de siège montée sur affût, manœuvrée par six frères. Elle est faite pour les murs, pas pour les hommes.',
    },
    [BuildingCode.ARMY_BARRACKS]: {
      name: 'Commanderie',
      description: 'Une cour carrée, une chapelle et un tableau d’honneur. Les recrues y apprennent la Règle avant les armes.',
    },
    [DefenseCode.WARDENS_BULWARK]: {
      name: 'Mur-bouclier',
      description: 'Une section de rempart mobile que les Frères poussent devant les pièces menacées. Elle prend les coups pour elles.',
    },
    [DefenseCode.WARDENS_HEAVY_TURRET]: {
      name: 'Pièce de rempart',
      description: 'Un canon de gros calibre sous coupole, alimenté en continu. Les Frères le servent par équipes de six.',
    },
    [BuildingCode.WARDENS_REPAIR]: {
      name: 'Forge des Frères',
      description: 'Une forge allumée en permanence, au pied du mur. Ce qui tombe au combat y est refondu dans la nuit.',
    },
    [TroopCode.DIGGERS_DIGGER]: {
      name: 'Frère reliquaire',
      description: 'Gants blancs, sacs scellés et registre d’inventaire. Il ne rapporte rien sans en noter la provenance.',
    },
    [BuildingCode.DIGGERS_MAPPER]: {
      name: 'Salle des relevés',
      description: 'Une grande table couverte des relevés de l’Ordre. Les zones non inventoriées y sont hachurées de rouge.',
    },
    [TechnologyCode.DIGGERS_STRATIGRAPHY]: {
      name: 'Inventaire des strates',
      description: 'Chaque couche de sol reçoit un numéro de dossier. Les Reliquaires savent ainsi où chercher l’objet suivant.',
    },
    [TroopCode.SHADOWS_SHADE]: {
      name: 'Inquisiteur gris',
      description: 'Il entre avec une lettre de mission et ressort avec tout le reste. Les sentinelles ordinaires ne le retiennent pas.',
    },
    [TroopCode.SHADOWS_SCAVENGER]: {
      name: 'Glaneur de champ de bataille',
      description: 'Un véhicule de récupération réglementaire. Il inventorie les épaves, puis les emporte.',
    },
    [BuildingCode.SHADOWS_DEN]: {
      name: 'Chambre close',
      description: 'Une salle d’interrogatoire, des registres de visiteurs et des gardes qui ne parlent pas. Les espions y sont attendus.',
    },
  },
}
