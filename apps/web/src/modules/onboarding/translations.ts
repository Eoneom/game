import type { DockEntryCode } from '@eoneom/api-client'

/** Dock labels (slice 057 §5), reused by the reveal message of slice 066. */
export const DOCK_ENTRY_LABELS: Record<DockEntryCode, string> = {
  city: 'Ville',
  buildings: 'Bâtiments',
  technologies: 'Technologies',
  troops: 'Troupes',
  defense: 'Défense',
  movements: 'Déplacements',
  objectives: 'Objectifs',
  events: 'Événements',
  reports: 'Rapports et courrier',
  journal: 'Journal',
  alliance: 'Alliance',
  guilds: 'Guildes',
  ranking: 'Classements',
  exchange: 'Bourse',
}

/** French copy of slice 066: the « Nouveau » tag, the reveal message, the player menu and the tutorial frame. */
export const ONBOARDING_COPY = {
  newTag: 'Nouveau',
  /** Screen reader suffix of a new entry (« Technologies, nouveau »). */
  newName: 'nouveau',
  revealed: (label: string) => `Nouvel accès dans le dock : ${label}.`,
  open: 'Ouvrir',
  playerMenu: (name: string) => `Menu du joueur : ${name}`,
  playerMenuFallback: 'Menu du joueur',
  profile: 'Profil',
  replay: 'Revoir le tutoriel',
  admin: 'Console opérateur',
  logout: 'Se déconnecter',
  stepOf: (index: number, total: number) => `Étape ${index} sur ${total}`,
  skip: 'Passer',
  previous: 'Précédent',
  next: 'Suivant',
  start: 'Commencer',
  dialog: 'Premiers pas',
}
