/**
 * Main panel screens (slice 057): which dock entry a route belongs to and how its panel is titled. A route that is no
 * screen (the map routes, `/`) shows the bare world. The entries are the dock codes of slice 066.
 */
export type DockEntryKey =
  | 'city'
  | 'buildings'
  | 'technologies'
  | 'troops'
  | 'defense'
  | 'movements'
  | 'objectives'
  | 'events'
  | 'reports'
  | 'journal'
  | 'alliance'
  | 'guilds'
  | 'ranking'
  | 'exchange'

export interface Screen {
  /** Remembers « Élargir » per screen. */
  key: string
  title: string
  /** Lit dock entry; `null` for screens without one (another player's profile, the expedition dialog). */
  entry: DockEntryKey | null
}

const trim = (pathname: string): string => (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname)

/**
 * The screen of a pathname, `null` for the bare world. `ownPlayerId` titles the player's own page « Profil »; it lights
 * no dock entry since « Profil » moved to the player menu (slice 066).
 */
export const screenOf = (pathname: string, ownPlayerId?: string | null): Screen | null => {
  const path = trim(pathname)
  const segments = path.split('/').filter(Boolean)
  const [ root, id, area, page ] = segments

  if (root === 'city' && id) {
    if (area === undefined || (area === 'base' && page === undefined)) {
      return { key: 'city', title: 'Tableau de bord', entry: 'city' }
    }
    if (area === 'base') {
      if (page === 'building') return { key: 'buildings', title: 'Bâtiments', entry: 'buildings' }
      if (page === 'technology') return { key: 'technologies', title: 'Technologies', entry: 'technologies' }
      if (page === 'troop') return { key: 'troops', title: 'Troupes', entry: 'troops' }
      if (page === 'defense') return { key: 'defense', title: 'Défense', entry: 'defense' }
    }
    if (area === 'world' && page === 'movement') {
      return segments[4] === 'send'
        ? { key: 'send', title: 'Envoyer des troupes', entry: 'movements' }
        : { key: 'movements', title: 'Déplacements', entry: 'movements' }
    }
    return null
  }

  if (root === 'outpost' && id) {
    if (area === undefined) return { key: 'outpost', title: 'Avant-poste', entry: 'city' }
    if (area === 'troop') return { key: 'troops', title: 'Troupes', entry: 'troops' }
    if (area === 'world' && page === 'movement') {
      return segments[4] === 'send'
        ? { key: 'send', title: 'Envoyer des troupes', entry: 'movements' }
        : { key: 'movements', title: 'Déplacements', entry: 'movements' }
    }
    return null
  }

  switch (root) {
  case 'objectives':
    return { key: 'objectives', title: 'Objectifs', entry: 'objectives' }
  case 'events':
    return { key: 'events', title: 'Événements', entry: 'events' }
  case 'inbox':
    // Rapports / Courrier tabs with their unread counts sit at the top of the panel body (`InboxTabs`).
    return id === 'mail'
      ? { key: 'inbox', title: 'Courrier', entry: 'reports' }
      : { key: 'inbox', title: 'Rapports', entry: 'reports' }
  case 'journal':
    return { key: 'journal', title: 'Journal', entry: 'journal' }
  case 'alliance':
    return { key: 'alliance', title: 'Alliance', entry: 'alliance' }
  case 'guilds':
    return { key: 'guilds', title: 'Guildes', entry: 'guilds' }
  case 'ranking':
    return { key: 'ranking', title: 'Classements', entry: 'ranking' }
  case 'exchange':
    return { key: 'exchange', title: 'Bourse', entry: 'exchange' }
  case 'player':
    return id && id === ownPlayerId
      ? { key: 'profile', title: 'Profil', entry: null }
      : { key: 'player', title: 'Profil du joueur', entry: null }
  case 'expedition':
    return { key: 'expedition', title: 'Expédition', entry: null }
  default:
    return null
  }
}

/** Dock entries whose « finished, not seen » badge resets when their panel opens (assumption 4). */
export type CompletionEntry = Extract<DockEntryKey, 'buildings' | 'technologies' | 'troops' | 'defense'>
