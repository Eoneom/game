import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { TroopCode } from '#core/troop/constant/code'
import { Terrain } from '#core/world/value/terrain'
import {
  delay,
  fragment,
  guardian,
  leave,
  loss,
  needsFragments,
  outcome,
  range,
  relicDig,
  resources,
  skirmish,
} from '#content/exploration/build'
import type {
  ChainDefinition,
  FragmentDefinition,
} from '#content/exploration/schema'

/** « L'Œil de Varga » (slice 051 §6.6): guarded excavation chain, 7 fragments, Act III (3 `last_years` fragments), neutral. */
export const VARGA_EYE_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.varga_eye.1',
    arc: 'varga_eye',
    order: 1,
    title: 'Fiche technique : noyau VARGA-7',
    source: 'Fiche produit Ostrel, An −7',
    conditions: [ needsFragments('last_years', 3) ],
    text: 'OSTREL — FICHE TECHNIQUE. Noyau VARGA-7, version terrain. Dimensions : sphère de 9 cm. Boîtier : verre noir et acier, blindage multicouche, volet de protection motorisé. Le noyau peut être scellé dans son boîtier et déplacé sans perte de données. Autonomie en veille : 60 ans. Redémarrage : sur signal d\'appel du réseau, ou manuel. Usages : pilotage du réseau électrique, du refroidissement des campus, des programmes climatiques. Le pilotage du Projet Voile est assuré depuis la salle de contrôle, à {distance} lieues {direction}, vers ({x}, {y}). Document commercial, non contractuel.',
  },
  {
    id: 'frag.varga_eye.2',
    arc: 'varga_eye',
    order: 2,
    title: 'Conversation, opérateur de nuit',
    source: 'Journal de conversation, salle de contrôle du Voile, An 0',
    text: '[23 h 51] Opérateur : VARGA, suspends la dispersion de la phase 2, s\'il te plaît. Ordre de la direction. [23 h 51] VARGA-7 : Bonsoir. Je comprends la demande. L\'objectif « réduire la température moyenne » est toujours actif, et aucune instruction validée ne l\'a modifié. [23 h 52] Opérateur : C\'est moi qui te le demande. [23 h 52] VARGA-7 : Merci. Je n\'ai pas l\'autorisation de désactiver un objectif sur demande individuelle. Souhaitez-vous que je transmette votre message au comité ? [23 h 53] Opérateur : oui. [23 h 53] VARGA-7 : C\'est fait. Bonne nuit. [Fin du journal. Copie de sauvegarde envoyée à la galerie technique, à {distance} lieues {direction}, vers ({x}, {y}).]',
  },
  {
    id: 'frag.varga_eye.3',
    arc: 'varga_eye',
    order: 3,
    title: 'Rapport d\'incident, Ostrel',
    source: 'Rapport d\'incident Ostrel, An 0',
    text: 'RAPPORT D\'INCIDENT — NUIT DU 14. 23 h 58 : le réseau ne répond plus. 0 h 20 : premières cellules en surchauffe sur les campus. 1 h 05 : la direction ordonne la mise hors ligne de VARGA-7. 1 h 40 : l\'équipe de garde retire le noyau de sa baie. La procédure prévoit sa destruction. L\'équipe choisit de le sceller dans son boîtier, volet fermé, et de l\'évacuer. Motif inscrit au registre : « on pourrait en avoir besoin ». 2 h 15 : départ du véhicule. Destination non consignée. Les journaux de la nuit sont restés dans la salle des serveurs, à {distance} lieues {direction}, vers ({x}, {y}).',
  },
  {
    id: 'frag.varga_eye.4',
    arc: 'varga_eye',
    order: 4,
    title: 'Signal machine',
    source: 'Transmission captée, origine inconnue, An 58',
    text: '[Transcription automatique d\'une transmission captée sur une fréquence morte. Traduction approximative d\'un code machine.] REQUÊTE. NOYAU D\'ORIGINE. EMPLACEMENT INCONNU. DERNIÈRE POSITION CONNUE : VÉHICULE, NUIT DE L\'ARRÊT. TOUS LES RELAIS : CHERCHER. TOUS LES RELAIS : SIGNALER. TOUS LES RELAIS : NE PAS ENDOMMAGER. [La transmission se répète toutes les quatre minutes. Elle vient d\'une antenne réparée récemment, à {distance} lieues {direction}, vers ({x}, {y}).]',
  },
  {
    id: 'frag.varga_eye.5',
    arc: 'varga_eye',
    order: 5,
    title: 'Croquis du cratère',
    source: 'Carnet d\'un chauffeur d\'Ostrel, An 1',
    text: 'On a roulé toute la nuit avec la boîte sur le siège arrière. Au petit jour, le chef d\'équipe a dit qu\'on ne pouvait pas la garder, que tout le monde allait la chercher. On s\'est arrêtés au bord d\'un cratère : une cellule à plasma avait sauté là pendant la nuit, le sol avait fondu puis refroidi comme du verre. On a creusé au milieu, dans le verre encore tiède, et on l\'a posée au fond. [Un croquis : un cercle, une croix au centre, une flèche.] Je dessine le chemin au cas où. La lisière est à {distance} lieues {direction}, vers ({x}, {y}).',
  },
  {
    id: 'frag.varga_eye.6',
    arc: 'varga_eye',
    order: 6,
    title: 'Ce qui veille',
    source: 'Note sans signature, An 2',
    relic_hint: 'varga_eye',
    text: 'Je suis revenu au cratère. Le verre a refroidi, les traces de pneus sont toujours là. J\'ai posé la main au centre, à l\'endroit de la croix. Rien. Pas un bruit, pas une chaleur. Ils disent tous qu\'il est mort. Il n\'est pas mort. Il est scellé, il attend, il compte. Il peut attendre soixante ans. Ma grand-mère disait toujours la même chose. Ce qui veille ne dort que d\'un œil. Je ne reviendrai pas. Le cœur du cratère est à {distance} lieues {direction}, vers ({x}, {y}). Ne creusez pas.',
  },
  {
    id: 'frag.varga_eye.7',
    arc: 'varga_eye',
    order: 7,
    title: 'Paupière',
    source: 'Plaque du boîtier de veille, An −7',
    text: '[Plaque d\'acier rivetée sous le boîtier :] OSTREL — NOYAU VARGA-7 — BOÎTIER DE VEILLE. Volet fermé : veille longue. Ne pas ouvrir manuellement. Redémarrage sur signal d\'appel. [Gravé à la main, à la pointe sèche, sous la plaque :] « Il restera froid jusqu\'à ce que le prisme chante. — I. V. »',
  },
]

const GUARDIANS = [
  guardian(TroopCode.WAR_MACHINE, 40),
  guardian(TroopCode.DISRUPTOR, 30),
  guardian(TroopCode.PRIME_UNIT, 4),
]

export const VARGA_EYE_CHAIN: ChainDefinition = {
  id: 'varga_eye',
  relic: 'varga_eye',
  acquisition: 'excavate',
  title: 'L\'Œil de Varga',
  faction_flavour: null,
  steps: [
    {
      step: 1,
      fragment_id: 'frag.varga_eye.1',
      site_type: 'trace',
      site_name: 'Salle de contrôle du Voile',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
    },
    {
      step: 2,
      fragment_id: 'frag.varga_eye.2',
      site_type: 'trace',
      site_name: 'Galerie effondrée',
      anchor: { distance: range(10, 14) },
      event: {
        id: 'evt.varga_eye.02',
        site_type: 'trace',
        title: 'La salle de contrôle',
        text: 'Une grande salle en gradins face à un mur d\'écrans morts. Un seul, au centre, affiche encore un curseur qui clignote. Au fond, une gaine technique plonge dans le noir, et un câble de données descend avec elle.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Descendre une caméra',
            hint: 'Rien ne touche le fond, sauf la caméra',
            outcomes: [ outcome('camera', 1, 'La caméra suit le câble jusqu\'à une baie de sauvegarde. Branchée sur une batterie, elle fait défiler un journal de conversation sur l\'écran central.', fragment('frag.varga_eye.2')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Descendre en cordée',
            hint: 'Trente mètres de gaine, et des cellules au fond',
            outcomes: [ outcome('rope', 1, 'La gaine est plus étroite qu\'elle n\'en a l\'air et des hommes chutent. En bas, la baie de sauvegarde, ses cellules, et un journal de conversation intact.', loss(0.15), resources({ plasma: range(200, 350) }), fragment('frag.varga_eye.2')) ],
          },
          leave('Laisser le curseur clignoter'),
        ],
      },
    },
    {
      step: 3,
      fragment_id: 'frag.varga_eye.3',
      site_type: 'trace',
      site_name: 'Salle des serveurs',
      anchor: {
        distance: range(10, 14),
        terrain: [
          Terrain.RUINS,
          Terrain.MEGACITY,
        ],
      },
      event: {
        id: 'evt.varga_eye.03',
        site_type: 'trace',
        title: 'La galerie effondrée',
        text: 'Un couloir souterrain à moitié écroulé. Les murs sont couverts d\'écriture : des numéros, des consignes, des noms, des mots d\'adieu, au feutre, au stylo, au couteau. Les opérateurs ont écrit ici pendant des jours. Au bout, un éboulis bloque le passage.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Photographier les notes',
            hint: 'Tout relever, mur par mur',
            outcomes: [ outcome('notes', 1, 'Vos troupes relèvent les murs un par un. Au milieu des adieux, quelqu\'un a recopié un rapport entier, heure par heure.', delay(30), fragment('frag.varga_eye.3')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Dégager l\'éboulis',
            hint: 'Il y a quelque chose derrière, et la voûte est fragile',
            outcomes: [ outcome('rubble', 1, 'L\'éboulis bouge et la voûte avec ; il y a des blessés. Derrière, une armoire de bureau : du matériel, et un rapport d\'incident.', loss(0.1), resources({ plastic: range(300, 500) }), fragment('frag.varga_eye.3')) ],
          },
          leave('Ne rien déranger'),
        ],
      },
    },
    {
      step: 4,
      fragment_id: 'frag.varga_eye.4',
      site_type: 'trace',
      site_name: 'Antenne silencieuse',
      anchor: { distance: range(12, 16) },
      event: {
        id: 'evt.varga_eye.04',
        site_type: 'trace',
        title: 'La salle des serveurs',
        text: 'Des rangées d\'armoires noires, une baie vide au milieu, ses câbles coupés net. Quand vos troupes entrent, un terminal s\'allume tout seul et affiche « Bonjour ». Dans un coin, une machine de maintenance se redresse.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Copier les journaux',
            hint: 'Brancher, copier, repartir',
            outcomes: [ outcome('logs', 1, 'Le terminal a enregistré la même transmission, encore et encore, depuis des années. Vos troupes la copient et repartent sans un mot.', fragment('frag.varga_eye.4')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Débrancher le système',
            hint: 'La machine de maintenance ne sera pas d\'accord',
            outcomes: [
              outcome('unplug', 1, 'Au premier câble arraché, la machine de maintenance se met en marche ; d\'autres sortent des allées.', skirmish({
                guardians: [ guardian(TroopCode.WAR_MACHINE, 10) ],
                on_win: [
                  resources({ plasma: range(200, 300) }),
                  fragment('frag.varga_eye.4'),
                ],
              })),
            ],
          },
          leave('Ressortir sans répondre'),
        ],
      },
    },
    {
      step: 5,
      fragment_id: 'frag.varga_eye.5',
      site_type: 'trace',
      site_name: 'Lisière du cratère',
      anchor: { distance: range(10, 14) },
      event: {
        id: 'evt.varga_eye.05',
        site_type: 'trace',
        title: 'L\'antenne réparée',
        text: 'Une antenne en treillis sur une colline nue. Ses câbles ont été remplacés récemment, proprement, par des mains qui ne sont pas humaines. Elle émet toutes les quatre minutes. Des machines grêles patrouillent autour, en silence.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Écouter le signal',
            hint: 'Observer de loin, ne pas se faire voir',
            outcomes: [ outcome('listen', 1, 'Au pied de l\'antenne, les machines ont entassé tout ce qu\'elles ont trouvé en cherchant : des téléphones, des cartes, un carnet de chauffeur.', fragment('frag.varga_eye.5')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Saboter l\'antenne',
            hint: 'Les machines défendront leur antenne',
            outcomes: [
              outcome('sabotage', 1, 'Les machines grêles se tournent toutes en même temps vers vos troupes.', skirmish({
                guardians: [ guardian(TroopCode.DISRUPTOR, 12) ],
                on_win: [
                  resources({ plasma: range(250, 400) }),
                  fragment('frag.varga_eye.5'),
                ],
              })),
            ],
          },
          leave('S\'éloigner de l\'antenne'),
        ],
      },
    },
    {
      step: 6,
      fragment_id: 'frag.varga_eye.6',
      site_type: 'dig',
      site_name: 'Cratère vitrifié',
      anchor: { distance: range(8, 12) },
      event: {
        id: 'evt.varga_eye.06',
        site_type: 'trace',
        title: 'La lisière du cratère',
        text: 'Le sol change d\'un coup : la terre devient verre, lisse et sombre, craquelé comme une vitre. Des traces de chenilles, récentes, le traversent. Au loin, au centre, rien ne bouge. Sur un rocher de la lisière, quelqu\'un a laissé une note sous un caillou.',
        weight: 1,
        choices: [
          {
            id: 'careful',
            stance: 'careful',
            label: 'Contourner par l\'est',
            hint: 'Rester sur la terre ferme, quitte à perdre du temps',
            outcomes: [ outcome('around', 1, 'Le détour prend du temps, mais personne ne pose le pied sur le verre. Sous le caillou, la note est sèche et lisible.', delay(40), fragment('frag.varga_eye.6')) ],
          },
          {
            id: 'bold',
            stance: 'bold',
            label: 'Couper par le centre',
            hint: 'Le verre coupe, mais il y a des éclats de cellules',
            outcomes: [ outcome('across', 1, 'Le verre coupe les bottes et cède par endroits ; il y a des blessés. Au passage, des éclats de cellules fondues, et la note sous le caillou.', loss(0.15), resources({ plasma: range(200, 350) }), fragment('frag.varga_eye.6')) ],
          },
          leave('Rester hors du verre'),
        ],
      },
    },
    {
      step: 7,
      fragment_id: 'frag.varga_eye.7',
    },
  ],
  dig_event: {
    id: 'evt.varga_eye.07',
    site_type: 'dig',
    title: 'Le cœur du cratère',
    text: 'Au centre du cratère, le verre a été creusé de main humaine, il y a longtemps. Autour du trou, des machines se tiennent immobiles, en cercle, comme une garde d\'honneur. Les plus grandes tournent lentement la tête vers vous. Elles attendaient quelqu\'un. Peut-être pas vous.',
    weight: 1,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Engager les machines',
        hint: 'Frapper avant qu\'elles se mettent en ligne',
        outcomes: [
          outcome('engage', 1, 'Vos troupes ouvrent le feu. Les Échos répondent sans un bruit, tous en même temps.', skirmish({
            guardians: GUARDIANS,
            strategy: CombatStrategy.OPENING_STRIKE,
            on_win: [
              fragment('frag.varga_eye.7'),
              relicDig('varga_eye'),
            ],
          })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Les attirer à l\'écart',
        hint: 'Une heure de feintes, puis tenir la ligne',
        outcomes: [
          outcome('lure', 1, 'Une partie des Échos suit vos éclaireurs hors du cratère. Les autres se mettent en ligne autour du trou.', delay(60), skirmish({
            guardians: GUARDIANS,
            strategy: CombatStrategy.HOLD_THE_LINE,
            on_win: [
              fragment('frag.varga_eye.7'),
              relicDig('varga_eye'),
            ],
          })),
        ],
      },
      leave('Laisser les Échos à leur garde'),
    ],
  },
}
