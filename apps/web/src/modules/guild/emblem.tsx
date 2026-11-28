import React from 'react'
import { Link } from '@tanstack/react-router'

import { useGuildOverview } from '#guild/hooks'
import { GUILD_GLYPHS, formatBoost } from '#guild/translations'
import { formatCountdown } from '#world-event/translations'
import { nextDailyResetAt } from '#ui/shell/clock'

/**
 * HUD guild badge (slices 056, 057): the guild's glyph, its boost and the time to the next fade (one step at 04:00),
 * linking to `/guilds`; nothing without guild.
 */
export const GuildEmblem: React.FC<{ now: number }> = ({ now }) => {
  const { data } = useGuildOverview()
  const code = data?.membership.guild_code
  if (!data || !code) return null
  const guild = data.guilds.find(entry => entry.code === code)
  const multiplier = data.membership.boost_multiplier
  const fade = multiplier > 1 ? formatCountdown(nextDailyResetAt(now) - now) : null
  return (
    <Link
      to="/guilds"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-rust/60 bg-plate px-2 py-1 text-caption text-amber-dim no-underline hover:border-amber/60 hover:text-amber hover:no-underline"
      title={`${guild?.name ?? ''} · élan ${formatBoost(multiplier)}${fade ? ` · baisse dans ${fade}` : ''}`}
    >
      <span aria-hidden>{GUILD_GLYPHS[code]}</span>
      <span className="sr-only">{guild?.name}</span>
      {multiplier > 1 ? (
        <>
          <span className="font-mono">Élan {formatBoost(multiplier)}</span>
          <span className="font-mono text-label">· {fade}</span>
        </>
      ) : <span>{guild?.name}</span>}
    </Link>
  )
}
