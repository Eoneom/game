import { BuildingCode } from '#core/building/constant/code'
import { DefenseCode } from '#core/defense/constant/code'
import {
  GuildCode,
  GuildServiceCode,
} from '#core/guild/constant/code'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import type { GuildRulesContent } from '#content/guilds/schema'

/** The rules of slice 056 §3 in French, identical for every faction. */
export const GUILD_RULES: GuildRulesContent = {
  guilds: {
    [GuildCode.BUILDERS]: {
      neutral_name: 'Bâtisseurs',
      domain: 'Bâtiments',
      passive: '+1 place dans la file de construction de chaque ville.',
      boost: 'Temps de construction divisé jusqu’à 2 (+10 % de vitesse par cran).',
    },
    [GuildCode.SCHOLARS]: {
      neutral_name: 'Savants',
      domain: 'Recherche',
      passive: '−10 % sur le coût des recherches.',
      boost: 'Temps de recherche divisé jusqu’à 2 (+10 % de vitesse par cran).',
    },
    [GuildCode.MERCHANTS]: {
      neutral_name: 'Marchands',
      domain: 'Eau et commerce',
      passive: '+2 ordres ouverts par ville à la Bourse ; convois d’échange 25 % plus rapides.',
      boost: 'Production d’eau jusqu’à × 2 (+10 % par cran).',
    },
    [GuildCode.HAULERS]: {
      neutral_name: 'Convoyeurs',
      domain: 'Transport et logistique',
      passive: '+20 % de capacité des transporteurs ; transporteurs de retour 25 % plus rapides.',
      boost: 'Vitesse des mouvements sans combat jusqu’à × 2 (+10 % par cran).',
    },
    [GuildCode.ARMY]: {
      neutral_name: 'Armée',
      domain: 'Attaque',
      passive: '+1 mouvement simultané.',
      boost: 'Attaque des troupes jusqu’à × 1,5 (+5 % par cran).',
    },
    [GuildCode.WARDENS]: {
      neutral_name: 'Gardiens',
      domain: 'Défenses',
      passive: '−25 % sur le temps de construction des défenses.',
      boost: 'Structure et dégâts des défenses jusqu’à × 1,5 (+5 % par cran).',
    },
    [GuildCode.DIGGERS]: {
      neutral_name: 'Fouilleurs',
      domain: 'Sites, fragments et reliques',
      passive: 'Chaque choix d’un événement de site montre son issue probable ; les sites se voient de 50 % plus loin.',
      boost: 'Récompenses des événements de site jusqu’à × 2 (+10 % par cran).',
    },
    [GuildCode.SHADOWS]: {
      neutral_name: 'Ombres',
      domain: 'Espionnage et épaves',
      passive: '+1 niveau d’espionnage pour les missions ; les épaves cachées se voient sur toute case explorée.',
      boost: 'Force d’espionnage et chargement des récupérations jusqu’à × 2 (+10 % par cran).',
    },
  },
  exclusives: {
    [BuildingCode.BUILDERS_WORKSHOP]: { effect: 'Surélévation : un bâtiment par niveau et par ville monte d’un niveau au-dessus de son maximum, pour 3 × le coût du dernier niveau (niveau max 5).' },
    [TroopCode.BUILDERS_ENGINEER]: { effect: 'En soutien dans une ville (la vôtre ou d’un joueur de votre faction), accélère sa file de construction de 5 % par ingénieur (plafond 50 %).' },
    [TechnologyCode.BUILDERS_PREFAB]: { effect: '−3 % sur le coût des bâtiments par niveau (niveau max 10).' },
    [BuildingCode.SCHOLARS_LIBRARY]: { effect: '+4 % de vitesse de recherche par niveau pour les recherches lancées depuis la ville ; le niveau 5 ouvre le Transfert de savoir (niveau max 10).' },
    [TechnologyCode.SCHOLARS_REVERSE]: { effect: 'Étude des reliques 15 % plus rapide par niveau ; au niveau 3, le Reliquaire laisse deviner la forme d’un pouvoir inconnu (niveau max 5).' },
    [TechnologyCode.SCHOLARS_METHOD]: { effect: 'Une place de plus dans la file de recherche aux niveaux 5 et 10 (niveau max 10).' },
    [BuildingCode.MERCHANTS_HOUSE]: { effect: 'Convertit plastique, champignon et plasma entre eux à (60 + 3 × niveau) % de leur valeur (le plasma vaut 4), jusqu’à 20 000 unités par niveau et par jour (niveau max 10).' },
    [TroopCode.MERCHANTS_CARAVAN]: { effect: 'Transporteur de 30 000 unités, lent et très résistant ; seulement pour les transports, les convois d’échange et les livraisons de commandes. N’attaque jamais.' },
    [TroopCode.HAULERS_MEGAHAULER]: { effect: 'Transporteur de 50 000 unités, vitesse 0,6, pour tous les mouvements qui portent des ressources.' },
    [BuildingCode.HAULERS_RELAY]: { effect: 'Les mouvements qui partent de la ville ou y arrivent vont 5 % plus vite par niveau ; au niveau 3, permet de tracer une route une fois par semaine (niveau max 5).' },
    [TroopCode.ARMY_ELITE]: { effect: 'Infanterie de ligne la plus solide : +30 % d’attaque et de défense sur l’infanterie de référence, pour 1,5 × son coût.' },
    [TroopCode.ARMY_BREACHER]: { effect: 'Unité de siège : dégâts doublés contre les défenses, faible contre les troupes.' },
    [BuildingCode.ARMY_BARRACKS]: { effect: '−3 % sur le temps de recrutement de toutes les unités de la ville par niveau (niveau max 10).' },
    [DefenseCode.WARDENS_BULWARK]: { effect: 'Défense lourde à grande structure ; tant qu’il en reste un, il absorbe 10 % des dégâts visant les autres défenses.' },
    [DefenseCode.WARDENS_HEAVY_TURRET]: { effect: 'La défense la plus meurtrière : 140 de dégâts par unité.' },
    [BuildingCode.WARDENS_REPAIR]: { effect: 'Après chaque défense de la ville, remet sur pied (5 × niveau) % des défenses détruites dans la bataille (niveau max 10).' },
    [TroopCode.DIGGERS_DIGGER]: { effect: 'Dans une expédition : une visite de plus avant que le site ne s’épuise pour vous, et +25 % de butin rapporté.' },
    [BuildingCode.DIGGERS_MAPPER]: { effect: 'Une fois par semaine, révèle dans le Journal un site caché par niveau ; au niveau 5, les sites de fouille montrent la force de leurs gardiens (niveau max 5).' },
    [TechnologyCode.DIGGERS_STRATIGRAPHY]: { effect: '+2 % par niveau de chances qu’un événement de site donne un fragment (niveau max 10).' },
    [TroopCode.SHADOWS_SHADE]: { effect: 'Espion qui compte pour 3 éclaireurs ; une mission d’Ombres seules échappe à la Détection en dessous du niveau 5.' },
    [TroopCode.SHADOWS_SCAVENGER]: { effect: 'Transporteur de récupération : capacité doublée sur « Récupérer », révèle les épaves des cases qu’il traverse.' },
    [BuildingCode.SHADOWS_DEN]: { effect: 'Les espions ennemis visant la ville réussissent 10 % moins souvent par niveau (niveau max 5).' },
  },
  services: {
    [GuildServiceCode.ASSISTED_BUILD]: {
      name: 'Chantier assisté',
      description: 'Le membre envoie le nombre d’ingénieurs demandé en soutien dans votre ville ; la commande est livrée quand ils y sont restés toute la durée.',
    },
    [GuildServiceCode.RAISE]: {
      name: 'Surélévation',
      description: 'Le membre dépense une Surélévation sur votre bâtiment, déjà à son maximum : vos ressources paient le niveau (3 × le dernier).',
    },
    [GuildServiceCode.KNOWLEDGE_TRANSFER]: {
      name: 'Transfert de savoir',
      description: 'Un membre en avance d’au moins 2 niveaux sur vous dans cette technologie vous en transmet un niveau, aussitôt. Une fois par semaine et par membre, jamais pour une technologie de guilde.',
    },
    [GuildServiceCode.RESEARCH_AGREEMENT]: {
      name: 'Accord de recherche',
      description: 'Pendant la durée choisie, vos recherches coûtent moins cher : 2 % par niveau de la Bibliothèque du membre. Un seul accord à la fois.',
    },
    [GuildServiceCode.ORDER]: {
      name: 'Commande',
      description: 'Le membre livre les ressources demandées dans votre ville ; la commande est livrée à l’arrivée de son convoi.',
    },
    [GuildServiceCode.CONVERSION]: {
      name: 'Conversion',
      description: 'Vos ressources sont mises en dépôt ; le membre vous livre leur équivalent converti par sa Maison de négoce et reçoit votre dépôt à l’arrivée.',
    },
    [GuildServiceCode.TRANSPORT]: {
      name: 'Transport',
      description: 'Les transporteurs du membre chargent vos ressources dans votre ville de départ et les livrent à destination. Perdues en route, elles sont perdues et la commande échoue sans pénalité.',
    },
    [GuildServiceCode.REPATRIATION]: {
      name: 'Rapatriement',
      description: 'Les transporteurs du membre vident votre avant-poste ou une case d’épaves et en livrent le contenu dans votre ville.',
    },
    [GuildServiceCode.PAID_REINFORCEMENT]: {
      name: 'Renfort à gages',
      description: 'Le membre poste des troupes d’au moins la puissance demandée dans votre ville, même hors alliance, pour la durée choisie.',
    },
    [GuildServiceCode.COMMISSIONED_RAID]: {
      name: 'Raid commandé',
      description: 'La commande est livrée quand le membre remporte une attaque sur la cible avant l’échéance. Le butin lui reste.',
    },
    [GuildServiceCode.REPAIR]: {
      name: 'Réparation',
      description: 'Pour une ville qui a perdu des défenses ces 72 dernières heures : l’équipe de soutien du membre y reste 6 h et vous récupérez 30 % des défenses perdues.',
    },
    [GuildServiceCode.FORTIFICATION]: {
      name: 'Fortification',
      description: 'Vous payez les défenses d’avance ; à l’arrivée de l’équipe de soutien du membre, elles sont bâties dans votre ville à sa vitesse.',
    },
    [GuildServiceCode.COMMISSIONED_EXPEDITION]: {
      name: 'Expédition commandée',
      description: 'Le membre mène une expédition sur le site : le butin lui revient, une copie de tout fragment trouvé rejoint votre Journal.',
    },
    [GuildServiceCode.SCOUTING]: {
      name: 'Repérage',
      description: 'Le membre explore la case choisie : les cases du rayon, leurs sites et leurs épaves deviennent connus de vous.',
    },
    [GuildServiceCode.COMMISSIONED_SPY]: {
      name: 'Espionnage commandé',
      description: 'La commande est livrée quand le membre réussit une mission d’espionnage sur la cible ; vous recevez une copie du rapport.',
    },
    [GuildServiceCode.SALVAGE]: {
      name: 'Récupération',
      description: 'Le membre récupère les épaves de la case et les livre dans votre ville.',
    },
  },
}
