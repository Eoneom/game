import { useSyncExternalStore } from 'react'

import { triggerFxBurst } from '#ui/fx'
import { CompletionEntry, DockEntryKey, screenOf } from '#ui/shell/screens'

/**
 * Completion feedback (slice 057 §8): a burst and a glow on the matching dock icon, and the « finished, not seen »
 * badges of the four catalogues, reset when their panel opens (assumption 4).
 */

const DOCK_GLOW_MS = 900

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const dockEntrySelector = (entry: DockEntryKey): string => `[data-dock-entry="${entry}"]`

/** Several buildings can finish together: one burst per icon within this window (batches notify once since slice 078). */
const BURST_THROTTLE_MS = 3000
const lastBurst = new Map<DockEntryKey, number>()

/** FxLayer burst centred on the dock icon, plus a short glow; nothing under reduced motion. */
export const burstOnDock = (entry: DockEntryKey, now = Date.now()): void => {
  if (typeof document === 'undefined' || prefersReducedMotion()) return
  if (now - (lastBurst.get(entry) ?? -Infinity) < BURST_THROTTLE_MS) return
  const element = document.querySelector<HTMLElement>(dockEntrySelector(entry))
  if (!element) return
  lastBurst.set(entry, now)
  const rect = element.getBoundingClientRect()
  triggerFxBurst(rect.left + rect.width / 2, rect.top + rect.height / 2)
  element.classList.add('dock-glow')
  setTimeout(() => element.classList.remove('dock-glow'), DOCK_GLOW_MS)
}

type Listener = () => void

let unseen: Record<CompletionEntry, number> = { buildings: 0, technologies: 0, troops: 0, defense: 0 }
const listeners = new Set<Listener>()
const emit = () => listeners.forEach(listener => listener())

const openEntry = (): DockEntryKey | null =>
  typeof window === 'undefined' ? null : screenOf(window.location.pathname)?.entry ?? null

export const clearUnseen = (entry: CompletionEntry): void => {
  if (unseen[entry] === 0) return
  unseen = { ...unseen, [entry]: 0 }
  emit()
}

/** One more finished item, unless its panel is the one open. */
const markUnseen = (entry: CompletionEntry): void => {
  if (openEntry() === entry) return
  unseen = { ...unseen, [entry]: unseen[entry] + 1 }
  emit()
}

/** The finished card glows once when its panel is open (§8). */
const glowFinishedRow = (entry: CompletionEntry, code: string): void => {
  if (typeof document === 'undefined' || prefersReducedMotion() || openEntry() !== entry) return
  const row = document.querySelector<HTMLElement>(`.main-panel [data-code="${code}"]`)
  if (!row) return
  row.classList.add('dock-glow')
  setTimeout(() => row.classList.remove('dock-glow'), DOCK_GLOW_MS)
}

/** A building, research, recruitment or defense finished: badge, burst, and a glow on its card when open. */
export const notifyCompletion = (entry: CompletionEntry, code?: string): void => {
  markUnseen(entry)
  burstOnDock(entry)
  if (code) glowFinishedRow(entry, code)
}

const subscribe = (listener: Listener) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useUnseenCount = (entry: CompletionEntry): number =>
  useSyncExternalStore(subscribe, () => unseen[entry], () => unseen[entry])

/** Tests: every badge back to 0. */
export const resetUnseen = (): void => {
  lastBurst.clear()
  unseen = { buildings: 0, technologies: 0, troops: 0, defense: 0 }
  emit()
}
