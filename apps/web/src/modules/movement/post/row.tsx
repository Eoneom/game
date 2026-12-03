import React, { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { CombatStrategy, type TroopPost } from '@eoneom/api-client'

import { Button } from '#ui/button'
import { ConfirmButton } from '#ui/confirm-button'
import { CoordinatesLink } from '#ui/coordinates-link'
import { TroopTranslations } from '#troop/translations'
import { terrainLabel } from '#map/relief'
import type { CellTerrain } from '#map/relief'
import { CargoIcons } from '#movement/cargo-icons'
import { CombatStrategyLabels } from '#movement/translations'
import { ambushBlocker, meetingLabel, postBadge, resumeLabel, timeLeftLabel } from '#movement/post/format'

const AnyLink = Link as unknown as React.ComponentType<{
  to: string
  search?: Record<string, unknown>
  className?: string
  children: React.ReactNode
}>

const linkClass = 'inline-block cursor-pointer rounded-sm border border-rust/50 px-3 py-1.5 text-meta uppercase tracking-wide text-amber-dim hover:border-rust hover:text-amber'

/** « 3 Éclaireurs, 1 Ombre ». */
const postTroopsLabel = (troops: TroopPost['troops']): string =>
  troops.map(troop => `${troop.count} ${TroopTranslations[troop.code].name}`).join(', ')

const hasCargo = (cargo: TroopPost['cargo']): boolean =>
  cargo.plastic > 0 || cargo.mushroom > 0 || cargo.plasma > 0 || cargo.water > 0

interface Props {
  post: TroopPost
  terrain: CellTerrain | undefined
  now: number
  pending: boolean
  /** « Envoyer… »: the send wizard from the post's cell; `null` without a location to open it from. */
  sendLink: { to: string, search: Record<string, string> } | null
  onAdvance: () => void
  onReturn: () => void
  onExtend: () => void
  onResume: () => void
  onAmbush: (enabled: boolean, strategy: CombatStrategy) => void
}

/**
 * One field post (slices 064 / 068 §15): its cell and terrain, troops, cargo, stance badge and time left, then the
 * orders: « Reprendre » (when a halted order exists), « Rentrer », « Embuscade » on / off, « Prolonger », « Envoyer… »,
 * and « Avancer vers… » for a reconnaissance.
 */
export const PostRow: React.FC<Props> = ({ post, terrain, now, pending, sendLink, onAdvance, onReturn, onExtend, onResume, onAmbush }) => {
  const [ strategy, setStrategy ] = useState<CombatStrategy>(post.combat_strategy ?? CombatStrategy.BALANCED)
  const ambushing = post.stance === 'ambush'
  const blocker = ambushing ? null : ambushBlocker(post)
  const strategyId = `post-strategy-${post.id}`

  return (
    <li className="surface-panel-inset space-y-1 p-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 text-body text-ink">
          <CoordinatesLink coordinates={post.coordinates} /> · {terrainLabel(terrain?.terrain)}
          {' '}
          <span className="ml-1 inline-block rounded-sm border border-amber/60 bg-chrome px-1.5 py-0.5 text-caption text-amber">{postBadge(post)}</span>
        </p>
        <p className="m-0 text-meta text-amber-dim">{timeLeftLabel(post.expires_at, now)}</p>
      </div>
      <p className="m-0 text-meta text-label">{postTroopsLabel(post.troops)}</p>
      {hasCargo(post.cargo) && <p className="m-0 text-meta text-label">Cargaison : <CargoIcons resources={post.cargo} /></p>}
      {post.intercept && <p className="m-0 text-meta text-amber">{meetingLabel(post.intercept.meet_at)}</p>}
      {post.site && <p className="m-0 text-meta text-amber">Site sur la case : {post.site.name}</p>}
      <div className="flex flex-wrap items-center gap-1 pt-1">
        {post.resume && (
          <Button variant="primary" disabled={pending} onClick={onResume}>{resumeLabel(post.resume)}</Button>
        )}
        {post.kind === 'reconnaissance' && post.stance === 'hold' && (
          <Button variant={post.resume ? 'ghost' : 'primary'} disabled={pending} onClick={onAdvance}>Avancer vers…</Button>
        )}
        <ConfirmButton disabled={pending} consequence="Vos troupes quittent la case et rentrent à l'emplacement le plus proche." onConfirm={onReturn}>
          Rentrer
        </ConfirmButton>
        <Button variant="ghost" disabled={pending} onClick={onExtend}>Prolonger</Button>
        {sendLink && <AnyLink to={sendLink.to} search={sendLink.search} className={linkClass}>Envoyer…</AnyLink>}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {!ambushing && !blocker && (
          <label htmlFor={strategyId} className="flex items-center gap-1 text-caption text-label">
            Stratégie
            <select
              id={strategyId}
              value={strategy}
              disabled={pending}
              onChange={event => setStrategy(event.target.value as CombatStrategy)}
              className="rounded-sm border border-rust/50 bg-chrome px-1 py-0.5 text-caption text-amber"
            >
              {Object.values(CombatStrategy).map(value => (
                <option key={value} value={value}>{CombatStrategyLabels[value]}</option>
              ))}
            </select>
          </label>
        )}
        <Button
          variant="ghost"
          aria-pressed={ambushing}
          disabled={pending || Boolean(blocker)}
          onClick={() => onAmbush(!ambushing, strategy)}
        >
          {ambushing ? 'Lever l\'embuscade' : 'Embuscade'}
        </Button>
        {blocker && <span className="text-caption text-label">{blocker}</span>}
        {ambushing && post.combat_strategy && (
          <span className="text-caption text-label">Stratégie : {CombatStrategyLabels[post.combat_strategy]}</span>
        )}
      </div>
    </li>
  )
}
