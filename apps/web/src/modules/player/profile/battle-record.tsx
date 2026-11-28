import React from 'react'
import type { PlayerProfileBattleRecord, PlayerProfileBiggestBattle } from '@eoneom/api-client'

import { formatDay } from '#helpers/transform'
import { PlayerLink } from '#player/link'
import {
  BattleRoleLabels,
  BattleTargetLabels,
  PROFILE_COPY,
  attacksLine,
  biggestBattleOutcomeLine,
  biggestBattlePointsLine,
  defensesLine,
  formatCount,
  hasNoBattle,
} from '#player/translations'

const Row: React.FC<{ label: string, children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[9rem_1fr] gap-2 text-meta">
    <dt className="text-muted">{label}</dt>
    <dd className="m-0 tabular-nums text-ink">{children}</dd>
  </div>
)

/** Biggest battle card: no location and no link to the (private) report. */
const BiggestBattleCard: React.FC<{ battle: PlayerProfileBiggestBattle }> = ({ battle }) => (
  <div className="space-y-0.5 rounded-sm border border-rust/40 p-2 text-meta">
    <p className="m-0 text-ink">
      {formatDay(battle.finished_at)} · {BattleRoleLabels[battle.role]} contre{' '}
      <PlayerLink
        id={battle.opponent.id}
        name={battle.opponent.name}
        alliance_tag={battle.opponent.alliance_tag}
        faction_code={battle.opponent.faction_code}
      />
    </p>
    <p className="m-0 text-label">{BattleTargetLabels[battle.target_kind]}</p>
    <p className="m-0 text-ink">{biggestBattleOutcomeLine(battle)}</p>
    <p className="m-0 text-label">{biggestBattlePointsLine(battle)}</p>
  </div>
)

/** « Palmarès » (slice 054): battle counters and the biggest battle. */
export const ProfileBattleRecord: React.FC<{ record: PlayerProfileBattleRecord }> = ({ record }) => (
  <section aria-labelledby="profile-battle-record" className="surface-panel-inset space-y-2 p-3">
    <h3 id="profile-battle-record" className="m-0 text-caption uppercase tracking-wider text-label">Palmarès</h3>
    {hasNoBattle(record) ? (
      <p className="m-0 text-body text-label">{PROFILE_COPY.noBattle}</p>
    ) : (
      <>
        <dl className="m-0 space-y-1">
          <Row label="Attaques">{attacksLine(record)}</Row>
          <Row label="Défenses">{defensesLine(record)}</Row>
          <Row label="Unités détruites">{formatCount(record.units_destroyed)}</Row>
          <Row label="Unités perdues">{formatCount(record.units_lost)}</Row>
        </dl>
        {record.biggest_battle ? (
          <div className="space-y-1">
            <h4 className="m-0 text-meta text-muted">Plus grande bataille</h4>
            <BiggestBattleCard battle={record.biggest_battle} />
          </div>
        ) : null}
      </>
    )}
  </section>
)
