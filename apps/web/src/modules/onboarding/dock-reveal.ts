import { useEffect, useRef } from 'react'
import { ALWAYS_DOCK_ENTRIES, type DockEntryCode, type OnboardingDataResponse } from '@eoneom/api-client'

import { useMarkDockSeen, useOnboarding } from '#onboarding/hooks'
import { DOCK_ENTRY_LABELS, ONBOARDING_COPY } from '#onboarding/translations'
import { pushRadio } from '#ui/radio/store'
import { burstOnDock } from '#ui/shell/completion'

export { DOCK_GROUPS } from '@eoneom/api-client'

/** Which dock entries render, and which carry « Nouveau » (slice 066 §1–3). */
export interface DockVisibility {
  shows: (entry: DockEntryCode) => boolean
  isNew: (entry: DockEntryCode) => boolean
}

/**
 * Dock visibility from the onboarding query: the revealed entries with their tag; while loading the always-entries
 * only, without tag; on an error every entry, without tag, so navigation never breaks.
 */
export const dockVisibility = ({ data, isError }: { data?: OnboardingDataResponse, isError: boolean }): DockVisibility => {
  if (data) {
    const rows = new Map(data.dock.map(row => [ row.entry, row ]))
    return { shows: entry => rows.has(entry), isNew: entry => rows.get(entry)?.seen === false }
  }
  if (isError) return { shows: () => true, isNew: () => false }
  return { shows: entry => ALWAYS_DOCK_ENTRIES.includes(entry), isNew: () => false }
}

type DockLocation = { cityId: string | null, outpostId: string | null }

const CITY_PAGES: Partial<Record<DockEntryCode, string>> = {
  city: '/base/',
  buildings: '/base/building',
  technologies: '/base/technology',
  troops: '/base/troop',
  defense: '/base/defense',
  movements: '/world/movement',
}

const OUTPOST_PAGES: Partial<Record<DockEntryCode, string>> = {
  city: '',
  troops: '/troop',
  movements: '/world/movement',
}

const EMPIRE_PAGES: Partial<Record<DockEntryCode, string>> = {
  objectives: '/objectives',
  events: '/events',
  reports: '/inbox/report',
  journal: '/journal',
  alliance: '/alliance',
  guilds: '/guilds',
  ranking: '/ranking',
  exchange: '/exchange',
}

/** Path the dock entry opens from the current location; `null` when it has none there (Bâtiments on an outpost). */
export const dockEntryPath = (entry: DockEntryCode, { cityId, outpostId }: DockLocation): string | null => {
  const empire = EMPIRE_PAGES[entry]
  if (empire) return empire
  if (cityId) return `/city/${cityId}${CITY_PAGES[entry] ?? ''}`
  if (outpostId && OUTPOST_PAGES[entry] !== undefined) return `/outpost/${outpostId}${OUTPOST_PAGES[entry]}`
  return null
}

/** Entries of the session's previous answer: the first answer is quiet, later ones announce what is new. */
let known: { player: string, entries: Set<DockEntryCode> } | null = null

/**
 * Appearance during a session (slice 066 §2.3): an entry that was not in the previous answer plays the completion burst
 * on its icon (nothing under reduced motion, `burstOnDock`) and an INFO radio message with « Ouvrir ». The Journal keeps
 * its own MONDE message of slice 059 (`useJournalAppearance`) instead.
 */
export const useDockAppearance = (data: OnboardingDataResponse | undefined, location: DockLocation): void => {
  const locationRef = useRef(location)
  locationRef.current = location
  useEffect(() => {
    if (!data) return
    const entries = data.dock.map(row => row.entry)
    if (!known || known.player !== data.player.id) {
      known = { player: data.player.id, entries: new Set(entries) }
      return
    }
    const seen = known.entries
    const fresh = entries.filter(entry => !seen.has(entry))
    for (const entry of fresh) {
      seen.add(entry)
      burstOnDock(entry)
      if (entry === 'journal') continue
      const path = dockEntryPath(entry, locationRef.current)
      pushRadio({
        id: `dock-revealed-${entry}`,
        channel: 'info',
        text: ONBOARDING_COPY.revealed(DOCK_ENTRY_LABELS[entry]),
        ...(path ? { action: ONBOARDING_COPY.open, link: { to: path } } : {}),
      })
    }
  }, [ data ])
}

/** Tests: forget the session's previous answer. */
export const resetDockAppearance = (): void => {
  known = null
}

/**
 * « Nouveau » goes away the first time the entry's screen opens, whatever the way in (slice 066 §3): one seen call per
 * entry and session, the cached answer updated at once. A hidden entry opened by URL stays unrevealed.
 */
export const useMarkSeenOnScreen = (entry: DockEntryCode | null): void => {
  const { data } = useOnboarding()
  const { mutate } = useMarkDockSeen()
  const sent = useRef(new Set<DockEntryCode>())
  useEffect(() => {
    if (!entry || !data) return
    const row = data.dock.find(candidate => candidate.entry === entry)
    if (!row || row.seen || sent.current.has(entry)) return
    sent.current.add(entry)
    mutate(entry)
  }, [ entry, data, mutate ])
}
