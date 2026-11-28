import React from 'react'
import { Link } from '@tanstack/react-router'

import { useGuildOverview } from '#guild/hooks'
import { GUILD_GLYPHS, formatBoost } from '#guild/translations'

/** Header emblem (§8): the guild's glyph and its boost, linking to `/guilds`; nothing without guild. */
export const GuildEmblem: React.FC = () => {
  const { data } = useGuildOverview()
  const code = data?.membership.guild_code
  if (!data || !code) return null
  const guild = data.guilds.find(entry => entry.code === code)
  const multiplier = data.membership.boost_multiplier
  return (
    <Link
      to="/guilds"
      className="inline-flex items-center gap-1 rounded-sm border border-rust/50 px-1.5 py-0.5 text-caption text-amber-dim hover:border-rust hover:text-amber"
      title={`${guild?.name ?? ''} · élan ${formatBoost(multiplier)}`}
    >
      <span aria-hidden>{GUILD_GLYPHS[code]}</span>
      <span className="sr-only">{guild?.name}</span>
      {multiplier > 1 ? <span className="font-mono">{formatBoost(multiplier)}</span> : null}
    </Link>
  )
}
