import { useSyncExternalStore } from 'react'
import type { Coordinates } from '@eoneom/api-client'

/**
 * Radio messages (slice 057): every alert and confirmation of the client, shown as an intercepted transmission at the
 * bottom-left of the world. Replaces the toasts.
 */
export type RadioChannel = 'alerte' | 'rapport' | 'chantier' | 'monde' | 'guilde' | 'info'

export const RADIO_CHANNEL_LABELS: Record<RadioChannel, string> = {
  alerte: 'ALERTE',
  rapport: 'RAPPORT',
  chantier: 'CHANTIER',
  monde: 'MONDE',
  guilde: 'GUILDE',
  info: 'INFO',
}

/** What a click on the message opens: a panel path, with its search params (often a `detail`). */
export interface RadioLink {
  to: string
  search?: Record<string, string | undefined>
}

/**
 * A second button on the message (slice 065 « Voir sur la carte »): it runs without dismissing the message. Once it no
 * longer applies, `disabled_reason` disables it and is shown in its place.
 */
export interface RadioExtraAction {
  label: string
  disabled_reason?: string
  run: (tools: { showOnMap: (coordinates: Coordinates) => void }) => void | Promise<void>
}

export interface RadioMessage {
  id: string
  channel: RadioChannel
  text: string
  /** Errors and ALERTE stay until dismissed or clicked; the others fade. */
  persistent: boolean
  link?: RadioLink
  /** Short call to action next to the text (« Décider », « Lire »). */
  action?: string
  extra?: RadioExtraAction
  created_at: number
}

export interface RadioInput {
  channel: RadioChannel
  text: string
  link?: RadioLink
  action?: string
  /** Same id = same message: it is replaced in place instead of stacking a copy. */
  id?: string
  /** An error on a non-alert channel (failed action): kept until dismissed. */
  error?: boolean
  extra?: RadioExtraAction
}

/** At most this many messages on screen; older ones slide out. */
const RADIO_STACK_LIMIT = 3
/** Non-persistent messages fade after this delay. */
export const RADIO_FADE_MS = 6000

type Listener = () => void

let messages: RadioMessage[] = []
const listeners = new Set<Listener>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()
let sequence = 0

const emit = () => listeners.forEach(listener => listener())

const clearTimer = (id: string) => {
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id)
}

export const dismissRadio = (id: string): void => {
  clearTimer(id)
  const next = messages.filter(message => message.id !== id)
  if (next.length === messages.length) return
  messages = next
  emit()
}

/** Shows a message (or replaces the one with the same id) and returns its id. */
export const pushRadio = (input: RadioInput): string => {
  const id = input.id ?? `radio-${++sequence}`
  const persistent = input.channel === 'alerte' || Boolean(input.error)
  const message: RadioMessage = {
    id,
    channel: input.channel,
    text: input.text,
    persistent,
    link: input.link,
    action: input.action,
    extra: input.extra,
    created_at: Date.now(),
  }
  clearTimer(id)
  const rest = messages.filter(entry => entry.id !== id)
  const next = [ ...rest, message ]
  // Over the limit, the oldest leave first, fading ones before persistent ones.
  while (next.length > RADIO_STACK_LIMIT) {
    const index = next.findIndex(entry => !entry.persistent)
    const [ removed ] = next.splice(index >= 0 && index < next.length - 1 ? index : 0, 1)
    clearTimer(removed.id)
  }
  messages = next
  if (!persistent) {
    timers.set(id, setTimeout(() => dismissRadio(id), RADIO_FADE_MS))
  }
  emit()
  return id
}

/** Updates the text of a shown message (grouped objectives count); no-op once it left. */
export const updateRadio = (id: string, text: string): void => {
  if (!messages.some(message => message.id === id)) return
  messages = messages.map(message => message.id === id ? { ...message, text } : message)
  emit()
}

/** Disables the extra button of a shown message with its reason; no-op once it left. */
export const disableRadioExtra = (id: string, reason: string): void => {
  if (!messages.some(message => message.id === id && message.extra)) return
  messages = messages.map(message => message.id === id && message.extra
    ? { ...message, extra: { ...message.extra, disabled_reason: reason } }
    : message)
  emit()
}

/** A failed action (translated error): ALERTE when it matters, else an INFO message kept until dismissed. */
export const radioError = (text: string, channel: RadioChannel = 'alerte'): string => pushRadio({ channel, text, error: true })

/** A confirmation of an action of the player. */
export const radioInfo = (text: string): string => pushRadio({ channel: 'info', text })

const subscribe = (listener: Listener) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const snapshot = () => messages

export const useRadioMessages = (): RadioMessage[] => useSyncExternalStore(subscribe, snapshot, snapshot)

/** Tests: empty the stack and its timers. */
export const resetRadio = (): void => {
  timers.forEach(timer => clearTimeout(timer))
  timers.clear()
  messages = []
  sequence = 0
  emit()
}
