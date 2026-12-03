import React from 'react'
import classNames from 'classnames'
import { useNavigate } from '@tanstack/react-router'

import { RADIO_CHANNEL_LABELS, RadioMessage, dismissRadio, useRadioMessages } from '#ui/radio/store'
import { useShowOnMap } from '#ui/coordinates-link'

type LinkNavigate = (options: { to: string, search?: Record<string, string | undefined> }) => void

/** Small radio set: antenna, body, dial. */
const RadioIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
    <path d="M7 8 17 3" strokeLinecap="round" />
    <rect x="3" y="8" width="18" height="12" rx="1.5" />
    <circle cx="15.5" cy="14" r="3" />
    <path d="M6 12h4M6 15h4M6 18h4" strokeLinecap="round" />
  </svg>
)

const CHANNEL_CLASSES: Record<RadioMessage['channel'], string> = {
  alerte: 'border-danger/80 text-danger',
  rapport: 'border-amber/70 text-amber',
  chantier: 'border-terminal/70 text-terminal',
  monde: 'border-copper/80 text-amber-dim',
  guilde: 'border-amber/60 text-amber',
  info: 'border-edge text-label',
}

/** The second button of a message (« Voir sur la carte »), disabled with its reason once it no longer applies. */
const RadioExtraButton: React.FC<{ extra: NonNullable<RadioMessage['extra']> }> = ({ extra }) => {
  const showOnMap = useShowOnMap()
  if (extra.disabled_reason) {
    return (
      <button type="button" disabled className="shrink-0 cursor-not-allowed self-center px-1 text-caption text-label" title={extra.disabled_reason}>
        {extra.disabled_reason}
      </button>
    )
  }
  return (
    <button
      type="button"
      className="shrink-0 cursor-pointer self-center px-1 text-meta font-semibold text-amber underline hover:text-ink"
      onClick={() => {
        void extra.run({ showOnMap: coordinates => showOnMap(coordinates, { centreOnly: true }) })
      }}
    >
      {extra.label}
    </button>
  )
}

const RadioRow: React.FC<{ message: RadioMessage, onOpen: (message: RadioMessage) => void }> = ({ message, onOpen }) => {
  const label = RADIO_CHANNEL_LABELS[message.channel]
  const body = (
    <>
      <span className="flex shrink-0 items-center gap-1.5">
        <RadioIcon />
        <span className="font-mono text-caption font-semibold tracking-[0.18em]">{label}</span>
      </span>
      <span className="min-w-0 flex-1 text-meta text-ink">
        {message.text}
        {message.link && message.action ? <span className="ml-1 font-semibold text-amber underline">{message.action}</span> : null}
      </span>
    </>
  )
  return (
    <li
      className={classNames(
        'radio-message terminal-lines pointer-events-auto relative flex items-start gap-1 rounded-sm border-l-4 border bg-plate/95 py-2 pl-3 pr-1 shadow-[0_6px_18px_rgba(0,0,0,0.5)]',
        CHANNEL_CLASSES[message.channel]
      )}
      data-channel={message.channel}
    >
      {message.link ? (
        <button
          type="button"
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left"
          onClick={() => onOpen(message)}
        >
          {body}
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-start gap-3">{body}</span>
      )}
      {message.extra ? <RadioExtraButton extra={message.extra} /> : null}
      <button
        type="button"
        className="shrink-0 cursor-pointer rounded-sm px-2 text-heading leading-none text-label hover:text-amber"
        aria-label={`Fermer le message ${label}`}
        onClick={() => dismissRadio(message.id)}
      >
        <span aria-hidden>×</span>
      </button>
    </li>
  )
}

/**
 * Radio messages (slice 057): up to three framed strips, newest at the bottom, with a short flicker on arrival.
 * A click opens the related panel or detail and dismisses the message.
 */
export const RadioStack: React.FC<{ className?: string, style?: React.CSSProperties }> = ({ className, style }) => {
  const messages = useRadioMessages()
  const navigate = useNavigate() as unknown as LinkNavigate

  const open = (message: RadioMessage) => {
    dismissRadio(message.id)
    if (message.link) navigate({ to: message.link.to, search: message.link.search })
  }

  return (
    <section aria-label="Radio" className={classNames('radio-stack pointer-events-none', className)} style={style}>
      <ol aria-live="polite" className="m-0 flex list-none flex-col gap-2 p-0">
        {messages.map(message => <RadioRow key={message.id} message={message} onOpen={open} />)}
      </ol>
    </section>
  )
}
