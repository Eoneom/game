import { useSyncExternalStore } from 'react'

/**
 * Tutorial run (slice 066 §5): a small module store, so the player menu can start a replay and the shell can make the
 * game inert while a bubble is open. `auto` runs report their outcome to the server, `replay` runs never do.
 */
export type TutorialMode = 'auto' | 'replay'

export interface TutorialRun {
  mode: TutorialMode
  /** Changes on every start: a replay restarts at step 1. */
  id: number
  /** Focused when the run started; focus goes back there on close. */
  opener: HTMLElement | null
}

let run: TutorialRun | null = null
let sequence = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(listener => listener())

export const startTutorial = (mode: TutorialMode): void => {
  const active = typeof document === 'undefined' ? null : document.activeElement
  run = { mode, id: ++sequence, opener: active instanceof HTMLElement && active !== document.body ? active : null }
  emit()
}

export const stopTutorial = (): void => {
  if (!run) return
  run = null
  emit()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useTutorialRun = (): TutorialRun | null => useSyncExternalStore(subscribe, () => run, () => run)

/** Automatic start, at most once per session (an `auto` run that closed, even if its POST failed, does not come back). */
let autoHandled = false
export const isAutoHandled = (): boolean => autoHandled
export const markAutoHandled = (): void => {
  autoHandled = true
}

/** Tests: no run, the automatic start available again. */
export const resetTutorial = (): void => {
  run = null
  autoHandled = false
  emit()
}
