import { StoryQuestText } from '#core/objective/type/story-quest'

/**
 * French titles and texts of the story quests (slice 051 §7), by quest code, served in `ObjectiveView.story`. Texts
 * point to the Journal and the map and never hold coordinates (the Journal does).
 */
export const STORY_QUEST_TEXTS: Record<string, StoryQuestText> = {
  chain_mother_compass_01: {
    title: 'Le convoi perdu',
    text: 'Un bordereau Ostrel signale « un instrument de navigation vivant » livré à la Coopérative d\'Orée. Votre Journal garde la trace du dernier relais.',
  },
  chain_mother_compass_02: {
    title: 'La fréquence',
    text: 'Suivez les relais du convoi jusqu\'à la fréquence que l\'instrument semblait écouter. Le Journal dit où chercher, la carte montre la piste.',
  },
  chain_mother_compass_03: {
    title: 'Le cœur de la boussole',
    text: 'L\'enveloppe de polymère avait besoin d\'un cœur. Retrouvez la puce de guidage au fond des puits d\'Ostrel-6, en suivant la piste du Journal.',
  },
  chain_mother_compass_04: {
    title: 'Reconstituer la Boussole-Mère',
    text: 'Les plans de Técla Orée sont complets. Rebâtissez la Boussole-Mère au Reliquaire de l\'une de vos villes.',
  },
  chain_strain_heart_01: {
    title: 'S-9',
    text: 'Une étiquette du Programme Humus parle d\'une souche qui digère le plastique. Votre Journal indique la serre de quarantaine.',
  },
  chain_strain_heart_02: {
    title: 'La lettre de Jonas',
    text: 'Un technicien disait entendre « le réseau ». Retrouvez ce qu\'il a écrit à sa sœur avant de partir vers la forêt.',
  },
  chain_strain_heart_03: {
    title: 'Sous les Racines-Mères',
    text: 'Le chant des porteurs situe la capsule mère. Dégagez-la au site de fouille que votre Journal indique.',
  },
  chain_rampart_key_01: {
    title: 'Le 4e Régiment',
    text: 'Un ordre de mission place le 4e Régiment de garde autour des campus Ostrel. Le Journal indique le poste de garde le plus proche.',
  },
  chain_rampart_key_02: {
    title: 'La nuit de l\'Effondrement',
    text: 'Remontez les rondes et les notes du commandant Marchetti jusqu\'au message intercepté la nuit de l\'Effondrement.',
  },
  chain_rampart_key_03: {
    title: 'Le serment',
    text: 'La clé a été démontée. Suivez l\'inventaire jusqu\'à la chapelle du régiment et lisez ce que les fondateurs ont juré.',
  },
  chain_rampart_key_04: {
    title: 'Reconstituer la Clé',
    text: 'Le schéma de la Clé est complet. Le Bastion a juré de ne jamais la rebâtir ; le Reliquaire de vos villes, lui, n\'a rien juré.',
  },
  chain_first_ash_censer_01: {
    title: 'Le premier verset',
    text: 'Les fidèles chantent une Première Cendre gardée dans un encensoir. Votre Journal indique l\'autel abandonné où commence la route.',
  },
  chain_first_ash_censer_02: {
    title: 'La route des os',
    text: 'Un pèlerin a parlé. Suivez la route qu\'il décrit, de halte en halte, jusqu\'à la carte gravée sur os.',
  },
  chain_first_ash_censer_03: {
    title: 'La Fosse de la Première Cendre',
    text: 'Mère Ocre a enterré l\'encensoir là où la première cendre est tombée. Ses gardiens veillent encore : venez avec une armée.',
  },
  chain_ostrel_prism_01: {
    title: 'Projet PRISME',
    text: 'Une note interne d\'Ostrel décrit une lentille pour concentrer le plasma des campus. Le Journal indique l\'annexe d\'optique.',
  },
  chain_ostrel_prism_02: {
    title: 'On n\'éclaire pas, on réveille',
    text: 'Suivez les cahiers de la chercheuse jusqu\'à la lettre d\'un collègue qui a préféré partir.',
  },
  chain_ostrel_prism_03: {
    title: 'Reconstituer le Prisme',
    text: 'Les plans du Prisme sont complets. Rebâtissez-le au Reliquaire. En marge, une demande : ne jamais le faire chanter.',
  },
  chain_varga_eye_01: {
    title: 'La fiche technique',
    text: 'Une fiche décrit un noyau qu\'on peut sceller et déplacer, « autonomie en veille : 60 ans ». Le Journal indique la salle de contrôle.',
  },
  chain_varga_eye_02: {
    title: 'Le noyau scellé',
    text: 'Remontez les journaux des opérateurs jusqu\'au rapport de la nuit où le noyau a été scellé plutôt que détruit.',
  },
  chain_varga_eye_03: {
    title: 'Le cratère vitrifié',
    text: 'Le boîtier a été enterré dans un cratère de verre. Atteignez le site de fouille que votre Journal indique.',
  },
  chain_varga_eye_04: {
    title: 'Ouvrir l\'Œil',
    text: 'Exhumez l\'Œil. Les machines qui gardent le cratère ne vous laisseront pas faire sans combattre.',
  },
  lore_before_01: {
    title: 'Le monde d\'avant',
    text: 'Réunissez quatre documents du monde d\'avant. Vos expéditions en trouvent dans les ruines ; le Journal les range.',
  },
  lore_before_02: {
    title: 'Tout ce qu\'ils avaient',
    text: 'Réunissez les huit documents du monde d\'avant. Certains n\'apparaissent qu\'une fois les premiers lus.',
  },
  lore_last_years_01: {
    title: 'Les dernières années',
    text: 'Réunissez quatre documents des dernières années. Ils dorment dans les laboratoires et les salles encore tièdes.',
  },
  lore_last_years_02: {
    title: 'Quarante ans de relevés',
    text: 'Réunissez les huit documents des dernières années.',
  },
}

/** French names of the story chains, by chain code. */
export const STORY_CHAIN_TITLES: Record<string, string> = {
  chain_mother_compass: 'La Boussole-Mère',
  chain_strain_heart: 'Le Cœur de Souche',
  chain_rampart_key: 'La Clé du Protocole Rempart',
  chain_first_ash_censer: 'L\'Encensoir de la Première Cendre',
  chain_ostrel_prism: 'Le Prisme Ostrel',
  chain_varga_eye: 'L\'Œil de Varga',
  lore_before: 'Le monde d\'avant',
  lore_last_years: 'Les dernières années',
}
