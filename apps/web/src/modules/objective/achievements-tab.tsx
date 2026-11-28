import React, { useId } from 'react'
import classNames from 'classnames'
import { ACHIEVEMENTS, type AchievementCode, type OwnAchievementView } from '@eoneom/api-client'

import { formatDay } from '#helpers/transform'
import { useOwnAchievements, useSetTitle } from '#objective/hooks'
import { ObjectiveProgress } from '#objective/parts'
import {
  ACHIEVEMENT_COPY,
  ACHIEVEMENT_TIER_LABELS,
  OBJECTIVE_COPY,
  achievementName,
} from '#objective/translations'

const TIER_TONE = {
  bronze: 'text-amber-dim',
  silver: 'text-ink',
  gold: 'text-amber',
} as const

/** Earned dates for the hover title: « Bronze · 3 sept. 2026 ». */
const earnedTitle = (achievement: OwnAchievementView): string | undefined => achievement.tiers.length
  ? achievement.tiers
    .map(tier => `${ACHIEVEMENT_TIER_LABELS[tier.tier]} · ${tier.backfilled ? 'avant le ' : ''}${formatDay(tier.earned_at)}`)
    .join('\n')
  : undefined

/** Unlocked titles: achievements whose gold tier is earned. */
const unlockedTitles = (achievements: OwnAchievementView[]): AchievementCode[] =>
  achievements.filter(achievement => achievement.tiers.some(tier => tier.tier === 'gold')).map(achievement => achievement.code)

const AchievementCard: React.FC<{ achievement: OwnAchievementView }> = ({ achievement }) => {
  const top = achievement.tiers[achievement.tiers.length - 1]
  const isPrivate = ACHIEVEMENTS[achievement.code].visibility === 'private'
  const copy = ACHIEVEMENT_COPY[achievement.code]
  const name = achievementName(achievement.code)

  return (
    <li
      title={earnedTitle(achievement)}
      className={classNames(
        'flex flex-col gap-1 rounded-sm border p-3',
        top ? 'border-rust/60 bg-chrome-2/80' : 'border-rust/30 bg-chrome/40'
      )}
    >
      <span className={classNames('line-clamp-2 text-body font-semibold', top ? 'text-amber' : 'text-label')}>{name}</span>
      <span className={classNames('text-meta', top ? TIER_TONE[top.tier] : 'text-label')}>
        {top ? ACHIEVEMENT_TIER_LABELS[top.tier] : OBJECTIVE_COPY.notEarned}
      </span>
      <span className="text-caption text-label">{copy.measure}</span>
      {achievement.next ? (
        <ObjectiveProgress
          compact
          progress={{ current: Math.min(achievement.current, achievement.next.threshold), target: achievement.next.threshold }}
          label={`${name} : vers ${ACHIEVEMENT_TIER_LABELS[achievement.next.tier]}`}
        />
      ) : (
        <span className="text-caption text-terminal">{OBJECTIVE_COPY.topTier}</span>
      )}
      {isPrivate ? (
        <span className="text-caption text-label"><span aria-hidden>🔒 </span>{OBJECTIVE_COPY.privateBadge}</span>
      ) : null}
    </li>
  )
}

const TitleSelect: React.FC<{ titleCode: AchievementCode | null, unlocked: AchievementCode[] }> = ({ titleCode, unlocked }) => {
  const setTitle = useSetTitle()
  const selectId = useId()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={selectId} className="text-meta text-label">{OBJECTIVE_COPY.titleLabel} :</label>
      <div className="w-64">
        <select
          id={selectId}
          className="field-input"
          value={titleCode ?? ''}
          disabled={setTitle.isPending}
          onChange={event => setTitle.mutate((event.target.value || null) as AchievementCode | null)}
        >
          <option value="">{OBJECTIVE_COPY.noTitle}</option>
          {unlocked.map(code => <option key={code} value={code}>{achievementName(code)}</option>)}
        </select>
      </div>
    </div>
  )
}

/** « Succès » tab (slice 052): the 24 achievements, earned or not, and the title select. */
export const AchievementsTab: React.FC = () => {
  const { data, isError } = useOwnAchievements()
  if (!data) {
    return <p className="m-0 text-meta text-label">{isError ? 'Données indisponibles.' : 'Chargement…'}</p>
  }
  return (
    <div className="space-y-4">
      <TitleSelect titleCode={data.title_code} unlocked={unlockedTitles(data.achievements)} />
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 @[48rem]:grid-cols-3 @[72rem]:grid-cols-4">
        {data.achievements.map(achievement => <AchievementCard key={achievement.code} achievement={achievement} />)}
      </ul>
    </div>
  )
}
