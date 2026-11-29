import { useSyncExternalStore } from 'react'

/** The report text survives closing and reopening the form until it is sent; in memory for the session (slice 063). */
let draft = ''
const listeners = new Set<() => void>()

export const getBugReportDraft = (): string => draft

export const setBugReportDraft = (value: string): void => {
  if (value === draft) return
  draft = value
  listeners.forEach(listener => listener())
}

export const clearBugReportDraft = (): void => setBugReportDraft('')

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useBugReportDraft = (): [string, (value: string) => void] => [
  useSyncExternalStore(subscribe, getBugReportDraft, getBugReportDraft),
  setBugReportDraft,
]
