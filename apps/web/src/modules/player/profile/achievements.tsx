import React, { useState } from 'react'
import classNames from 'classnames'
import type { AchievementCode, PlayerAchievementView } from '@eoneom/api-client'

import { formatDay, formatDayMonth } from '#helpers/transform'
import { AchievementTierLabels, PROFILE_COPY, achievementName, tierRank } from '#player/translations'

interface AchievementCardData {
  code: AchievementCode
  /** Highest earned tier. */
  top: PlayerAchievementView
  /** Every earned tier, lowest first. */
  history: PlayerAchievementView[]
  latest: number
}

/** One card per achievement at its highest tier, latest unlock first. */
export const achievementCards = (achievements: PlayerAchievementView[]): AchievementCardData[] => {
  const by_code = new Map<AchievementCode, PlayerAchievementView[]>()
  for (const view of achievements) {
    by_code.set(view.code, [ ...(by_code.get(view.code) ?? []), view ])
  }
  return [ ...by_code.entries() ]
    .map(([ code, views ]) => {
      const history = [ ...views ].sort((a, b) => tierRank(a.tier) - tierRank(b.tier))
      return {
        code,
        top: history[history.length - 1],
        history,
        latest: Math.max(...views.map(view => view.earned_at)),
      }
    })
    .sort((a, b) => b.latest - a.latest)
}

/** « Argent · 14 oct. 2026 », or « Argent · avant le 1 déc. 2026 » for a backfilled tier. */
export const tierDateLabel = (view: PlayerAchievementView, withYear = true): string => {
  const date = withYear ? formatDay(view.earned_at) : formatDayMonth(view.earned_at)
  return `${AchievementTierLabels[view.tier]} · ${view.backfilled ? `avant le ${formatDay(view.earned_at)}` : date}`
}

const AchievementCard: React.FC<{ card: AchievementCardData, open: boolean, onToggle: () => void }> = ({ card, open, onToggle }) => (
  <li className="relative">
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={classNames(
        'flex w-full cursor-pointer flex-col gap-1 rounded-sm border p-2 text-left transition-colors',
        open ? 'border-amber/60 bg-chrome' : 'border-rust/40 bg-chrome-2/80 hover:border-rust'
      )}
    >
      <span className="line-clamp-2 text-body text-amber">{achievementName(card.code)}</span>
      <span className="text-meta text-ink">{AchievementTierLabels[card.top.tier]}</span>
      <span className="text-caption text-label">{tierDateLabel(card.top)}</span>
    </button>
    {open ? (
      <div role="dialog" aria-label={achievementName(card.code)} className="absolute left-0 z-20 mt-1 w-full rounded-sm border border-rust/60 bg-chrome p-2 shadow-lg">
        <ul className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
          {card.history.map(view => <li key={view.tier}>{tierDateLabel(view, false)}</li>)}
        </ul>
      </div>
    ) : null}
  </li>
)

/** « Succès » (slice 054): public achievements from slice 052, empty until it ships. */
export const ProfileAchievements: React.FC<{ achievements: PlayerAchievementView[] }> = ({ achievements }) => {
  const [ openCode, setOpenCode ] = useState<AchievementCode | null>(null)
  const cards = achievementCards(achievements)

  return (
    <section aria-labelledby="profile-achievements" className="surface-panel-inset space-y-2 p-3">
      <h3 id="profile-achievements" className="m-0 text-caption uppercase tracking-wider text-label">
        Succès{cards.length > 0 ? ` (${cards.length})` : ''}
      </h3>
      {cards.length === 0 ? (
        <p className="m-0 text-body text-label">{PROFILE_COPY.noAchievement}</p>
      ) : (
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 md:grid-cols-3 xl:grid-cols-4">
          {cards.map(card => (
            <AchievementCard
              key={card.code}
              card={card}
              open={openCode === card.code}
              onToggle={() => setOpenCode(current => current === card.code ? null : card.code)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
