import type { StoryEventText } from '#core/world-event/type/story-event'

/**
 * French titles and bodies of the story world events (slice 051 §8): narrated scenes in the present tense, shown and
 * never explained. Visible to every player whatever their Journal progress, so no Act II or III name appears here.
 * Served in `WorldEventView.story`; the chat announcement uses the title and the first sentence.
 */
export const STORY_EVENT_TEXTS: Record<string, StoryEventText> = {
  story_first_ruins: {
    title: 'Les bâtiments blancs',
    body: 'La dernière tempête a arraché des collines entières de gravats. Là où il n\'y avait que des ruines grises se dressent maintenant des bâtiments blancs, lisses, scellés, sans une fenêtre aux étages bas. Sur chaque porte, le même nom, en lettres sobres : Ostrel. Un air plus frais que le vent sort encore des grilles d\'aération. D\'un campement à l\'autre, les fouilleurs se passent le mot et préparent leurs cordes.',
  },
  story_emergency_broadcast: {
    title: 'La boucle',
    body: 'À la tombée du jour, toutes les vieilles radios se mettent à parler en même temps. Une voix calme, sans souffle, répète le même message : « Alerte chaleur extrême. Rejoignez le site climatisé le plus proche. » Elle énumère des adresses que plus personne ne connaît, rappelle de boire de l\'eau et de penser aux voisins âgés, puis recommence, toutes les quatre minutes. Sur les hauteurs, des tours que l\'on croyait mortes clignotent à nouveau.',
  },
  story_ash_bells: {
    title: 'Les cloches de cendre',
    body: 'Toute la nuit, les cloches de la Liturgie sonnent d\'un bout à l\'autre des ruines. Aux carrefours, des fidèles au front barbouillé de gris répètent la même phrase à qui passe : « les fouilleurs remuent la Première Cendre ». À l\'aube, des autels neufs fument au bord des routes. Les éclaireurs reviennent tous avec la même nouvelle : les colonnes de pénitents se rassemblent, et la Nuit des cendres n\'est plus très loin.',
  },
  story_resonance: {
    title: 'La note',
    body: 'Cette nuit, à la même seconde, tous les inducteurs du monde vacillent. Les lampes baissent, remontent, et pendant un instant chaque bobine fait entendre la même note grave, comme un diapason frappé très loin. Puis tout reprend comme avant. Au matin, des voyageurs racontent que des laboratoires blancs, scellés depuis toujours, ont entrouvert leurs portes pendant la nuit.',
  },
  story_gaze: {
    title: 'Ce qui regarde en retour',
    body: 'Pendant une nuit entière, chaque écran mort des ruines se rallume. Ni image ni son : un curseur clignote, au même rythme, sur des vitres fendues par milliers. Ceux qui s\'en approchent jurent qu\'il les suit. À l\'aube, les écrans s\'éteignent ensemble, et une brume blanche monte lentement des cratères. Quelque chose a regardé en retour.',
  },
}
