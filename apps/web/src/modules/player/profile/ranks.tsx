import React from 'react'
import { Link } from '@tanstack/react-router'
import classNames from 'classnames'
import { RankingCategory, RankingKind, type PlayerProfileDataResponse } from '@eoneom/api-client'

import { RankingCategoryLabels, formatPoints, formatRankChange } from '#ranking/translations'
import { PROFILE_COPY, formatRankPosition } from '#player/translations'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, string>
  className?: string
  children: React.ReactNode
}>

/** « Classements » (slice 054): one row per category, linking to the rankings page where the player appears. */
export const ProfileRanks: React.FC<{ ranks: PlayerProfileDataResponse['ranks'] }> = ({ ranks }) => (
  <section aria-labelledby="profile-ranks" className="surface-panel-inset space-y-2 p-3">
    <h3 id="profile-ranks" className="m-0 text-caption uppercase tracking-wider text-label">Classements</h3>
    {ranks === null ? (
      <p className="m-0 text-body text-label">{PROFILE_COPY.ranksPending}</p>
    ) : (
      <ul className="m-0 list-none space-y-1 p-0">
        {Object.values(RankingCategory).map(category => {
          const position = ranks.positions.find(entry => entry.category === category)
          return (
            <li key={category} className="grid grid-cols-[7rem_1fr_3rem_auto] items-baseline gap-2 text-meta">
              <span className="text-muted">{RankingCategoryLabels[category]}</span>
              {position ? (
                <>
                  <RouterLink
                    to="/ranking"
                    search={{ category, kind: RankingKind.PLAYER, page: String(position.page) }}
                    className="tabular-nums text-amber hover:underline"
                  >
                    {formatRankPosition(position.rank, position.ranked_count)}
                  </RouterLink>
                  <span
                    className={classNames(
                      'tabular-nums',
                      position.rank_change_24h !== null && position.rank_change_24h > 0 && 'text-terminal',
                      position.rank_change_24h !== null && position.rank_change_24h < 0 && 'text-danger',
                      (position.rank_change_24h === null || position.rank_change_24h === 0) && 'text-label'
                    )}
                  >
                    {formatRankChange(position.rank_change_24h)}
                  </span>
                  <span className="text-right tabular-nums text-ink">{formatPoints(position.points)} pts</span>
                </>
              ) : (
                <span className="col-span-3 text-label">{PROFILE_COPY.unranked}</span>
              )}
            </li>
          )
        })}
      </ul>
    )}
  </section>
)
