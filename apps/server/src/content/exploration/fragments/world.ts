import type { WorldEntryDefinition } from '#content/exploration/schema'

/**
 * « Chroniques du monde » entries unlocked for everyone by story world events (slices 051 §8 and 053), one per story
 * event, so the shared lore stays readable after the announcement. Documents of the present day; not counted in
 * `fragments_found`.
 */
export const WORLD_ENTRIES: WorldEntryDefinition[] = [
  {
    id: 'frag.world.1',
    order: 1,
    title: 'Les portes blanches',
    source: 'Carnet d\'un fouilleur, après la grande tempête',
    text: 'Troisième jour depuis la tempête. La colline du nord n\'existe plus : le vent a tout emporté, et dessous il y avait des murs. Des murs blancs, propres, comme lavés de la veille. Pas de fenêtres en bas. Des portes partout, toutes fermées, toutes marquées du même mot : OSTREL, parfois suivi d\'un chiffre. On a collé l\'oreille contre une grille : ça souffle encore, et l\'air est frais. Marek dit que ce sont des entrepôts. Je lui ai demandé pourquoi on aurait mis des barbelés et trois rangées de clôtures autour d\'un entrepôt. Il n\'a pas répondu. Demain, on essaie la porte de l\'est.',
  },
  {
    id: 'frag.world.2',
    order: 2,
    title: 'Transcription de la boucle',
    source: 'Relevé radio, relais de la Crête',
    text: '« Alerte chaleur extrême. Température prévue cet après-midi : quarante-neuf degrés. Rejoignez le site climatisé le plus proche. Sites ouverts : Campus Ostrel-3, niveau zéro ; gymnase municipal ; galerie commerciale du Pont. Buvez de l\'eau régulièrement. Pensez à vos voisins âgés. Les coupures d\'eau sont maintenues de quatorze heures à dix-neuf heures. Ce message sera répété. » [Note de l\'opérateur :] La boucle dure quatre minutes et douze secondes. Elle a démarré sur toutes les fréquences à la fois. On a coupé notre émetteur pour vérifier : elle continue. Elle ne vient pas de chez nous.',
  },
  {
    id: 'frag.world.3',
    order: 3,
    title: 'Homélie de la nuit des cloches',
    source: 'Liturgie des cendres, recopiée par un pèlerin',
    text: 'Écoutez, vous qui creusez. / Vous ouvrez les tombes blanches et vous respirez la poussière de l\'avant. / Vous emportez ce que le feu avait pris, et vous le rallumez dans vos villes. / La Première Cendre s\'est posée pour que le monde dorme. Vous la remuez avec vos pelles. / Alors les cloches sonnent, et les pénitents se lèvent. / Nous viendrons de nuit, sans colère, comme vient la fièvre. / Nous ne prendrons pas vos murs. Nous prendrons ce qui brûle. / Que ceux qui veillent gardent leurs feux bas. / Que tombe encore la cendre.',
  },
  {
    id: 'frag.world.4',
    order: 4,
    title: 'Rapport de quart, inducteur central',
    source: 'Ingénieur de ville, nuit de la note',
    text: 'À 2 h 14, chute de tension sur l\'ensemble du réseau de la ville, durée inférieure à une seconde. Aucune surcharge, aucun défaut relevé. Pendant la chute, les bobines de l\'inducteur ont vibré sur une fréquence unique, audible depuis la salle de contrôle. Cette fréquence n\'est configurée nulle part dans nos réglages. Les villes voisines signalent le même phénomène, à la même seconde. Les vieux postes de radio du dépôt se sont allumés seuls et ont émis la même note. Tout a été remis en service sans intervention. Tout fonctionne normalement. Je le note quand même.',
  },
  {
    id: 'frag.world.5',
    order: 5,
    title: 'Le curseur',
    source: 'Témoignages recueillis à l\'aube, plusieurs campements',
    text: '« Les écrans de la vieille gare se sont allumés vers minuit. Tous. Même ceux qui n\'avaient plus de câble. » — « Il n\'y avait rien dessus. Juste un petit trait qui clignotait, en haut à gauche. » — « Ma fille dit qu\'il la suivait d\'un écran à l\'autre. Je ne l\'ai pas crue. Ensuite je l\'ai vu aussi. » — « Juste avant l\'aube, sur un seul écran, une ligne s\'est écrite toute seule. Je sais lire. Il y avait : Objectif toujours actif. » — « Après, tout s\'est éteint d\'un coup, et la brume est montée des cratères. »',
  },
]
