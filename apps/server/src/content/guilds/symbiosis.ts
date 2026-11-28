import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import { FactionCode } from '#core/faction/constant/code'
import { GuildCode } from '#core/guild/constant/code'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import type { GuildFactionContent } from '#content/guilds/schema'

/** La Symbiose (slice 056 §2): life with the souche, growth rather than construction, the language of the forest. */
export const SYMBIOSIS_GUILDS: GuildFactionContent = {
  faction_code: FactionCode.THE_SYMBIOSIS,
  guilds: {
    [GuildCode.BUILDERS]: {
      name: 'Les Tisseurs de Racines',
      description: 'Ils ne bâtissent pas : ils guident. Sous leurs mains, le mycélium prend la forme d’un mur, puis d’une salle.',
    },
    [GuildCode.SCHOLARS]: {
      name: 'Les Liseurs de Spores',
      description: 'Ils lisent dans les anneaux de croissance ce que la souche a appris. Leurs doigts sont tachés de vert jusqu’au poignet.',
    },
    [GuildCode.MERCHANTS]: {
      name: 'Les Échangeurs de Sève',
      description: 'La sève circule, disent-ils, et ce qui ne circule pas pourrit. Ils font circuler.',
    },
    [GuildCode.HAULERS]: {
      name: 'Les Porteurs du Mycélium',
      description: 'Ils suivent les filaments sous la terre comme d’autres suivent une route. Leurs bêtes ne se perdent jamais.',
    },
    [GuildCode.ARMY]: {
      name: 'Les Crocs de la Canopée',
      description: 'Ils descendent des arbres sans bruit et y remontent avant la riposte. On ne voit d’eux que les marques.',
    },
    [GuildCode.WARDENS]: {
      name: 'Les Gardiens de l’Écorce',
      description: 'L’écorce cède, se referme et durcit. Les Gardiens ont appris la patience de ce qu’ils protègent.',
    },
    [GuildCode.DIGGERS]: {
      name: 'Les Fouisseurs',
      description: 'Ils creusent là où les racines hésitent. La souche, disent-ils, sait où dorment les choses d’avant.',
    },
    [GuildCode.SHADOWS]: {
      name: 'Les Mues Silencieuses',
      description: 'Ils changent de peau comme de nom. Une mue abandonnée sur un seuil veut dire qu’ils sont déjà passés.',
    },
  },
  exclusives: {
    [BuildingCode.BUILDERS_WORKSHOP]: {
      name: 'Chambre des Racines-Maîtresses',
      description: 'Au cœur de la ville, une salle où les plus vieilles racines se croisent. Les Tisseurs y décident ce qui poussera plus haut.',
    },
    [TroopCode.BUILDERS_ENGINEER]: {
      name: 'Tisseur de charpente',
      description: 'Il pose la main sur la paroi et le mycélium s’épaissit. On l’accueille comme on accueille la pluie.',
    },
    [TechnologyCode.BUILDERS_PREFAB]: {
      name: 'Bouturage de structures',
      description: 'Des murs prélevés sur un mur sain, replantés ailleurs. Ils reprennent en quelques jours.',
    },
    [BuildingCode.SCHOLARS_LIBRARY]: {
      name: 'Mycothèque',
      description: 'Des milliers de cultures en bocaux, étiquetées à la main. Chacune garde le souvenir d’un sol.',
    },
    [TechnologyCode.SCHOLARS_REVERSE]: {
      name: 'Lecture des souches mortes',
      description: 'Laisser la souche envahir un objet d’avant et regarder par où elle passe. Elle trouve les circuits avant nous.',
    },
    [TechnologyCode.SCHOLARS_METHOD]: {
      name: 'Croissance parallèle',
      description: 'Plusieurs cultures côte à côte, chacune sur sa question. Les Liseurs comparent ce qui pousse le mieux.',
    },
    [BuildingCode.MERCHANTS_HOUSE]: {
      name: 'Pressoir à sève',
      description: 'Une presse de bois noir où le champignon devient liant et le plastique devient terreau. Rien ne s’y perd tout à fait.',
    },
    [TroopCode.MERCHANTS_CARAVAN]: {
      name: 'Carapace porteuse',
      description: 'Une bête lente à la carapace épaisse, chargée jusqu’au ciel. Les flèches glissent sur son dos.',
    },
    [TroopCode.HAULERS_MEGAHAULER]: {
      name: 'Bête de somme fongique',
      description: 'Elle a poussé pendant trois saisons avant de pouvoir porter. Elle portera trois saisons de plus.',
    },
    [BuildingCode.HAULERS_RELAY]: {
      name: 'Nœud de mycélium',
      description: 'Un carrefour de filaments où les Porteurs sentent l’état de toutes les pistes. Les convois en repartent guidés.',
    },
    [TroopCode.ARMY_ELITE]: {
      name: 'Croc de la Canopée',
      description: 'Écorce greffée sur la peau, griffes d’os. Il tombe des branches au milieu des rangs ennemis.',
    },
    [TroopCode.ARMY_BREACHER]: {
      name: 'Bélier d’écorce',
      description: 'Un tronc vivant porté par vingt bras. Les racines qu’il plante dans les murs les fendent de l’intérieur.',
    },
    [BuildingCode.ARMY_BARRACKS]: {
      name: 'Tanière des Crocs',
      description: 'Des alcôves creusées dans les racines, où les jeunes Crocs apprennent à tomber sans bruit.',
    },
    [DefenseCode.WARDENS_BULWARK]: {
      name: 'Carapace d’écorce',
      description: 'Une coque vivante qui s’étend devant les autres défenses. Elle saigne de la sève et se referme.',
    },
    [DefenseCode.WARDENS_HEAVY_TURRET]: {
      name: 'Gueule-à-épines',
      description: 'Une excroissance massive qui projette des épines durcies. Elle boit beaucoup et frappe fort.',
    },
    [BuildingCode.WARDENS_REPAIR]: {
      name: 'Serre de cicatrisation',
      description: 'Des bacs de culture où repoussent les défenses tombées. Après l’assaut, la serre se met à fumer.',
    },
    [TroopCode.DIGGERS_DIGGER]: {
      name: 'Fouisseur',
      description: 'Il glisse entre les racines et ressort couvert de terre, les bras pleins. La souche lui a montré le chemin.',
    },
    [BuildingCode.DIGGERS_MAPPER]: {
      name: 'Réseau de mémoire',
      description: 'Un tapis de filaments relié à tous les sols explorés. Parfois, il frémit au-dessus d’un endroit oublié.',
    },
    [TechnologyCode.DIGGERS_STRATIGRAPHY]: {
      name: 'Lecture des couches',
      description: 'La souche digère chaque couche à sa vitesse. Il suffit de regarder ce qu’elle laisse de côté.',
    },
    [TroopCode.SHADOWS_SHADE]: {
      name: 'Mue silencieuse',
      description: 'Elle prend la couleur des feuilles et l’odeur du sol. Les guetteurs ordinaires ne sentent rien passer.',
    },
    [TroopCode.SHADOWS_SCAVENGER]: {
      name: 'Dévoreur d’épaves',
      description: 'Il digère le métal tordu et le recrache en blocs propres. Les champs de bataille l’attirent comme le sucre.',
    },
    [BuildingCode.SHADOWS_DEN]: {
      name: 'Terrier aveugle',
      description: 'Des galeries sans fin qui se referment derrière les intrus. Les espions en ressortent rarement par où ils sont entrés.',
    },
  },
}
