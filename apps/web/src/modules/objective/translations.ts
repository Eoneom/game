import type {
  AchievementCode,
  AchievementTier,
  GuideStepCode,
  ObjectiveKind,
  TaskCode,
} from '@eoneom/api-client'
import { formatInteger } from '#helpers/number'

/** Where a Guide hint's « Y aller » leads; city pages use the current city. The Enceinte is built from Défense (slice 066). */
export type ObjectiveLinkTarget = 'building' | 'technology' | 'troop' | 'defense' | 'map' | 'exchange' | 'alliance' | 'guilds'

export const OBJECTIVE_LINK_LABELS: Record<ObjectiveLinkTarget, string> = {
  building: 'Bâtiments',
  technology: 'Technologies',
  troop: 'Troupes',
  defense: 'Défense',
  map: 'Carte',
  exchange: 'Bourse',
  alliance: 'Alliance',
  guilds: 'Guildes',
}

type GuideStepCopy = { title: string, hint: string, link: ObjectiveLinkTarget }

/** French copy of the 25 Guide steps (slices 052 / 056). */
export const GUIDE_STEP_COPY: Record<GuideStepCode, GuideStepCopy> = {
  guide_recycling: {
    title: 'Relancer le recyclage',
    hint: 'Le centre de recyclage produit le plastique. Montez-le au niveau 2.',
    link: 'building',
  },
  guide_farm: {
    title: 'Cultiver',
    hint: 'La ferme à champignons nourrit la colonie. Montez-la au niveau 2.',
    link: 'building',
  },
  guide_energy: {
    title: 'Rétablir le courant',
    hint: 'Sans énergie, la production ralentit. Montez le panneau solaire au niveau 2.',
    link: 'building',
  },
  guide_storage: {
    title: 'Mettre à l\'abri',
    hint: 'Les entrepôts fixent votre stock maximal. Construisez un entrepôt de plastique et un entrepôt de champignons.',
    link: 'building',
  },
  guide_lab: {
    title: 'Rouvrir le laboratoire',
    hint: 'Le laboratoire débloque les technologies.',
    link: 'building',
  },
  guide_architecture: {
    title: 'Première recherche',
    hint: 'Lancez une recherche depuis Technologies : Architecture.',
    link: 'technology',
  },
  guide_architecture_2: {
    title: 'Plans de reconstruction',
    hint: 'Architecture 2 débloque l\'usine de clonage.',
    link: 'technology',
  },
  guide_cloning: {
    title: 'L\'usine de clonage',
    hint: 'L\'usine de clonage forme vos unités.',
    link: 'building',
  },
  guide_scouts: {
    title: 'Premiers éclaireurs',
    hint: 'Recrutez 3 éclaireurs depuis Troupes.',
    link: 'troop',
  },
  guide_explore: {
    title: 'Explorer les environs',
    hint: 'Envoyez un éclaireur depuis la carte : Explorer.',
    link: 'map',
  },
  guide_reconnaissance: {
    title: 'Pousser plus loin',
    hint: 'Depuis une reconnaissance, faites avancer vos éclaireurs vers une case voisine.',
    link: 'map',
  },
  guide_site: {
    title: 'Un site d\'intérêt',
    hint: 'Les sites d\'intérêt cachent des histoires.',
    link: 'map',
  },
  guide_journal: {
    title: 'Le Journal',
    hint: 'Chaque fragment rejoint votre Journal.',
    link: 'map',
  },
  guide_outpost: {
    title: 'Un avant-poste',
    hint: 'Sur la carte, choisissez une case riche explorée : « Établir un avant-poste ». N\'importe quelle unité suffit, même un éclaireur.',
    link: 'map',
  },
  guide_outpost_work: {
    title: 'Faire travailler l\'avant-poste',
    hint: 'Rendez l\'avant-poste permanent, puis stationnez-y des cultivateurs ou des récupérateurs (usine de clonage 2) : ils récoltent sur place.',
    link: 'troop',
  },
  guide_carriers: {
    title: 'Transporteurs',
    hint: 'La récolte reste stockée à l\'avant-poste. Recrutez 2 transporteurs (usine de clonage 3) pour la ramener.',
    link: 'troop',
  },
  guide_transport: {
    title: 'Ravitailler la ville',
    hint: 'Depuis l\'avant-poste, envoyez la récolte à la ville avec « Transporter ». Une route peut ensuite le faire pour vous.',
    link: 'map',
  },
  guide_command_center: {
    title: 'Centre de commandement',
    hint: 'Plus de mouvements simultanés.',
    link: 'building',
  },
  guide_guild: {
    title: 'Choisir une guilde',
    hint: 'Un métier : un bonus permanent, des exclusivités et des commandes à honorer pour votre faction.',
    link: 'guilds',
  },
  guide_wall: {
    title: 'L\'Enceinte',
    hint: 'L\'Enceinte accueille vos défenses.',
    link: 'defense',
  },
  guide_water: {
    title: 'Eau pure',
    hint: 'L\'eau pure est la monnaie de la Bourse. Construisez un purificateur d\'eau.',
    link: 'building',
  },
  guide_trading_post: {
    title: 'Comptoir d\'échange',
    hint: 'Le comptoir ouvre la Bourse de votre faction.',
    link: 'building',
  },
  guide_trade: {
    title: 'Premier échange',
    hint: 'Achetez ou vendez un lot à la Bourse.',
    link: 'exchange',
  },
  guide_alliance: {
    title: 'Rejoindre une alliance',
    hint: 'Seul, on tient moins longtemps.',
    link: 'alliance',
  },
  guide_garrison: {
    title: 'Une garnison',
    hint: 'Une ville sans garnison est une proie. Réunissez 10 unités de combat.',
    link: 'troop',
  },
  guide_victory: {
    title: 'Première victoire',
    hint: 'Espionnez une base système, puis attaquez. Une défense tenue compte aussi.',
    link: 'map',
  },
}

type TaskCopy = { title: string, describe: (target: number) => string }

const count = (value: number): string => formatInteger(value)

/** French copy of the task pool (slice 052). */
const TASK_COPY: Record<TaskCode, TaskCopy> = {
  task_build: {
    title: 'Chantiers',
    describe: target => `Terminez ${count(target)} niveaux de bâtiments`,
  },
  task_research: {
    title: 'Recherches',
    describe: target => target > 1 ? `Terminez ${count(target)} niveaux de technologies` : 'Terminez un niveau de technologie',
  },
  task_recruit: {
    title: 'Recrutement',
    describe: target => `Recrutez ${count(target)} unités`,
  },
  task_fortify: {
    title: 'Fortifier',
    describe: target => `Construisez ${count(target)} défenses`,
  },
  task_explore: {
    title: 'Reconnaissance',
    describe: target => `Terminez ${count(target)} explorations`,
  },
  task_sites: {
    title: 'Fouilles',
    describe: target => target > 1 ? `Explorez ${count(target)} sites d'intérêt` : 'Explorez un site d\'intérêt',
  },
  task_transport: {
    title: 'Logistique',
    describe: target => `Livrez ${count(target)} transports`,
  },
  task_trade: {
    title: 'Commerce',
    describe: target => target > 1 ? `Concluez ${count(target)} échanges à la Bourse` : 'Concluez un échange à la Bourse',
  },
  task_spy: {
    title: 'Renseignement',
    describe: target => target > 1 ? `Réussissez ${count(target)} missions d'espionnage` : 'Réussissez une mission d\'espionnage',
  },
  task_raid: {
    title: 'Raid',
    describe: target => target > 1 ? `Gagnez ${count(target)} attaques` : 'Gagnez une attaque',
  },
  task_loot: {
    title: 'Butin',
    describe: target => `Pillez ${count(target)} ressources`,
  },
  task_solidarity: {
    title: 'Solidarité',
    describe: target => target > 1 ? `Envoyez ${count(target)} renforts à vos alliés` : 'Envoyez un renfort à un allié',
  },
  task_salvage: {
    title: 'Récupération',
    describe: target => `Récupérez ${count(target)} ressources d'épaves`,
  },
}

type AchievementCopy = { name: string, measure: string }

/** French names (= gold titles) and measures of the 24 achievements (slice 052). */
export const ACHIEVEMENT_COPY: Record<AchievementCode, AchievementCopy> = {
  builder: { name: 'Bâtisseur', measure: 'niveaux de bâtiments terminés' },
  scholar: { name: 'Érudit', measure: 'niveaux de technologies terminés' },
  recruiter: { name: 'Recruteur', measure: 'unités recrutées' },
  fortifier: { name: 'Bâtisseur de remparts', measure: 'défenses construites' },
  pathfinder: { name: 'Éclaireur', measure: 'explorations terminées' },
  site_seeker: { name: 'Fouilleur', measure: 'sites d\'intérêt explorés' },
  cartographer: { name: 'Cartographe', measure: 'cases cartographiées' },
  landholder: { name: 'Seigneur des terres', measure: 'cases de territoire tenues' },
  archivist: { name: 'Archiviste', measure: 'fragments du Journal trouvés' },
  storyteller: { name: 'Chroniqueur', measure: 'histoires achevées' },
  relic_bearer: { name: 'Porteur de vestiges', measure: 'vestiges obtenus' },
  founder: { name: 'Fondateur', measure: 'villes fondées' },
  pioneer: { name: 'Pionnier', measure: 'avant-postes installés' },
  convoy: { name: 'Convoyeur', measure: 'ressources transportées' },
  trader: { name: 'Négociant', measure: 'échanges conclus' },
  water_baron: { name: 'Baron de l\'eau', measure: 'eau pure gagnée à la Bourse' },
  conqueror: { name: 'Conquérant', measure: 'attaques gagnées' },
  bulwark: { name: 'Inébranlable', measure: 'défenses tenues' },
  scourge: { name: 'Fléau', measure: 'unités ennemies détruites' },
  city_taker: { name: 'Occupant', measure: 'occupations' },
  shadow: { name: 'Ombre', measure: 'missions d\'espionnage réussies' },
  brother_in_arms: { name: 'Frère d\'armes', measure: 'renforts arrivés chez vos alliés' },
  ash_watcher: { name: 'Veilleur des cendres', measure: 'vagues de la horde repoussées' },
  salvager: { name: 'Ferrailleur', measure: 'ressources récupérées sur les épaves' },
  assiduous: { name: 'Assidu', measure: 'tâches du jour récupérées' },
  guide_complete: { name: 'Diplômé des ruines', measure: 'Guide terminé' },
  craftsman: { name: 'Homme de métier', measure: 'commandes de guilde livrées' },
  ambusher: { name: 'Embusqué', measure: 'rencontres gagnées en campagne' },
  liberator: { name: 'Libérateur', measure: 'libérations' },
  rainmaker: { name: 'Perce-nuages', measure: 'ensemencements' },
}

export const ACHIEVEMENT_TIER_LABELS: Record<AchievementTier, string> = {
  bronze: 'Bronze',
  silver: 'Argent',
  gold: 'Or',
}

/** Name of an achievement or of the title it unlocks; the code for an unknown code. */
export const achievementName = (code: string): string =>
  (ACHIEVEMENT_COPY as Record<string, AchievementCopy | undefined>)[code]?.name ?? code

export const guideStepTitle = (code: string): string =>
  (GUIDE_STEP_COPY as Record<string, GuideStepCopy | undefined>)[code]?.title ?? code

const taskTitle = (code: string): string =>
  (TASK_COPY as Record<string, TaskCopy | undefined>)[code]?.title ?? code

export const taskDescription = (code: string, target: number): string =>
  (TASK_COPY as Record<string, TaskCopy | undefined>)[code]?.describe(target) ?? ''

export const OBJECTIVE_COPY = {
  navEntry: 'Objectifs',
  navBadge: 'à récupérer',
  pageTitle: 'Objectifs',
  claim: 'Récupérer',
  claimed: 'Récupérée',
  claimAll: 'Tout récupérer',
  skip: 'Passer cette étape',
  goThere: 'Y aller',
  /** Slice 078: the objective target line. */
  targets: 'À atteindre',
  reached: '(atteint)',
  levelShort: (level: number) => `niv. ${formatInteger(level)}`,
  alreadyDone: 'Déjà accompli !',
  reward: 'Récompense',
  rewardCity: 'Ville',
  reroll: 'Changer cette tâche',
  today: 'Aujourd\'hui',
  thisWeek: 'Cette semaine',
  eventRewards: 'Récompenses d\'événements',
  eventReward: 'Récompense d\'événement',
  guideFinished: 'Guide terminé',
  closedSteps: (done: number) => `Étapes terminées (${done})`,
  skipped: 'Passée',
  noTask: 'Aucune tâche pour l\'instant.',
  storyEmpty: 'Explorez les sites d\'intérêt pour découvrir des histoires.',
  storyHidden: '???',
  /** Lore story quests (slice 059 §5): the found count, never the target. */
  loreFound: (count: number) => `${formatInteger(count)} fragment${count > 1 ? 's' : ''} trouvé${count > 1 ? 's' : ''}`,
  privateBadge: 'Visible par vous seul',
  titleLabel: 'Titre affiché',
  noTitle: 'aucun',
  notEarned: 'Pas encore obtenu',
  topTier: 'Palier maximal atteint',
} as const

export const OBJECTIVE_TABS = [
  { id: 'guide', label: 'Guide' },
  { id: 'tasks', label: 'Tâches' },
  { id: 'story', label: 'Quêtes' },
  { id: 'achievements', label: 'Succès' },
] as const

export type ObjectiveTab = typeof OBJECTIVE_TABS[number]['id']

export const isObjectiveTab = (value: unknown): value is ObjectiveTab =>
  OBJECTIVE_TABS.some(tab => tab.id === value)

/** « Étape 9 / 25 ». */
export const stepLabel = (index: number, total: number): string => `Étape ${index} / ${total}`

/** « Expire dans 2 h » (hours rounded up, minutes under an hour). */
export const expiresInLabel = (remainingMs: number): string => {
  const minutes = Math.max(1, Math.ceil(remainingMs / 60_000))
  return minutes >= 60 ? `Expire dans ${Math.ceil(minutes / 60)} h` : `Expire dans ${minutes} min`
}

/** Title of an objective, whatever its kind. */
export const objectiveTitle = (objective: { kind: ObjectiveKind, code: string, story: { title: string } | null }): string => {
  switch (objective.kind) {
  case 'guide':
    return guideStepTitle(objective.code)
  case 'daily':
  case 'weekly':
    return taskTitle(objective.code)
  case 'story':
    return objective.story?.title ?? objective.code
  case 'reward':
    // World event rewards (slice 053).
    return objective.code === 'ash_night' ? 'Nuit des cendres — récompense' : OBJECTIVE_COPY.eventReward
  }
}

/** Toast copy of one `objective:completed` event; story titles come from the server (`storyTitle`). */
export const completionToastText = (
  event: { kind: ObjectiveKind | 'achievement', code: string, tier: AchievementTier | null },
  storyTitle?: string
): string => {
  switch (event.kind) {
  case 'guide':
    return `Objectif accompli : ${guideStepTitle(event.code)} — récompense disponible`
  case 'daily':
  case 'weekly':
    return `Tâche accomplie : ${taskTitle(event.code)}`
  case 'story':
    return storyTitle ? `Quête accomplie : ${storyTitle}` : 'Quête accomplie'
  case 'reward':
    return 'Récompense d\'événement disponible'
  case 'achievement': {
    const tier = event.tier ? ACHIEVEMENT_TIER_LABELS[event.tier] : ''
    const base = `Succès débloqué : ${achievementName(event.code)} (${tier})`
    return event.tier === 'gold' ? `${base} — nouveau titre disponible` : base
  }
  }
}

/** « 4 objectifs accomplis ». */
export const groupedToastText = (total: number): string => `${total} objectifs accomplis`
