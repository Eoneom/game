import React from 'react'
import classNames from 'classnames'

import { formatCoordinates } from '#helpers/coordinates'

import type { AdminSystemPlayerBrain } from '@eoneom/api-client'
import { formatDate } from '#admin/format'
import { formatCompact } from '#helpers/number'

import {
  AI_GOAL_LABEL,
  AI_GOAL_STATUS_LABEL,
  formatAiLabel,
} from './labels'

const STATUS_CLASS: Record<string, string> = {
  active: 'border-emerald-600/50 text-emerald-400',
  saving: 'border-amber/60 text-amber',
  blocked: 'border-red-600/50 text-red-400',
  done: 'border-rust/40 text-amber-dim',
}

const goalName = (code: string): string => AI_GOAL_LABEL[code] ?? code

/** Goals with their chains, pacing, last decisions and memory of one AI empire (slice 058 §9). */
export const SystemPlayerBrainPanel: React.FC<{ brain?: AdminSystemPlayerBrain }> = ({ brain }) => {
  if (!brain) {
    return (
      <p className="m-0 text-meta text-amber-dim">Aucun objectif enregistré (en attente du premier tick IA).</p>
    )
  }
  const open = brain.goals.filter(goal => goal.status !== 'done')
  const done = brain.goals.filter(goal => goal.status === 'done')
  const chained = open.filter(goal => goal.chain.length > 0).slice(0, 3)

  return (
    <div className="space-y-3">
      <section aria-label="Objectifs">
        <h3 className="field-label m-0 mb-1 text-label">Objectifs ({open.length} ouverts)</h3>
        <ul className="m-0 list-none space-y-1 p-0">
          {open.map(goal => (
            <li key={goal.code} className="admin-surface-nested rounded-sm p-2 text-caption text-amber">
              <div className="flex flex-wrap items-center gap-2">
                <span className={classNames('rounded-sm border px-1.5 py-0.5 uppercase tracking-wide', STATUS_CLASS[goal.status] ?? STATUS_CLASS.done)}>
                  {AI_GOAL_STATUS_LABEL[goal.status] ?? goal.status}
                </span>
                <span className="text-meta">{goalName(goal.code)}</span>
                <span className="text-amber-dim">priorité {goal.priority}</span>
              </div>
              <p className="m-0 mt-1 text-amber-dim">{formatAiLabel(goal.reason)}</p>
              {goal.next_step && (
                <p className="m-0 mt-0.5">Prochaine étape : {formatAiLabel(goal.next_step)}</p>
              )}
            </li>
          ))}
        </ul>
        {done.length > 0 && (
          <p className="m-0 mt-1 text-caption text-amber-dim">
            Atteints : {done.map(goal => goalName(goal.code)).join(', ')}
          </p>
        )}
      </section>

      {chained.length > 0 && (
        <section aria-label="Chaînes">
          <h3 className="field-label m-0 mb-1 text-label">Chaînes des objectifs prioritaires</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {chained.map(goal => (
              <div key={goal.code} className="admin-surface-nested rounded-sm p-2 text-caption">
                <p className="m-0 mb-1 text-amber">{goalName(goal.code)}</p>
                <ol className="m-0 list-none space-y-0.5 p-0">
                  {goal.chain.map((step, index) => (
                    <li key={`${goal.code}-${index}`} className={step.met ? 'text-emerald-400' : 'text-amber-dim'}>
                      {step.met ? '✓ ' : '· '}
                      {formatAiLabel(step.label)}
                      {!step.met && step.missing ? <span> — {step.missing}</span> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>
      )}

      {brain.pacing && (
        <section aria-label="Rythme">
          <h3 className="field-label m-0 mb-1 text-label">Rythme</h3>
          <p className="m-0 text-caption text-amber-dim">
            Référence : {brain.pacing.reference
              ? `${brain.pacing.reference.name} (score ${brain.pacing.reference.score})`
              : 'aucun joueur humain, référence fixe'}
            {' · '}calculé {formatDate(brain.pacing.computed_at)}
          </p>
          <table className="mt-1 w-full text-caption text-amber">
            <thead>
              <tr className="text-left text-amber-dim">
                <th className="font-normal">Mesure</th>
                <th className="font-normal">Actuel</th>
                <th className="font-normal">Objectif</th>
              </tr>
            </thead>
            <tbody>
              {([
                [
                  'Villes',
                  brain.pacing.current.cities,
                  brain.pacing.targets.cities,
                ],
                [
                  'Avant-postes',
                  brain.pacing.current.outposts,
                  brain.pacing.targets.outposts,
                ],
                [
                  'Niveaux de bâtiments',
                  brain.pacing.current.building_levels,
                  brain.pacing.targets.building_levels,
                ],
                [
                  'Puissance d\'armée',
                  brain.pacing.current.army_power,
                  brain.pacing.targets.army_power,
                ],
              ] as const).map(([ label, current, target ]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td className={current >= target ? 'text-emerald-400' : undefined}>{formatCompact(current)}</td>
                  <td>{formatCompact(target)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {brain.upkeep ? (
        <section aria-label="Entretien">
          <h3 className="field-label m-0 mb-1 text-label">Entretien</h3>
          <p className="m-0 text-caption text-amber" data-upkeep>
            {formatCompact(Math.round(brain.upkeep.rate_per_hour))}/h
            {' · '}{brain.upkeep.share === null ? 'sans production' : `${Math.round(brain.upkeep.share * 100)} % de la production`}
            {' · '}statut {brain.upkeep.status}
            {' · '}puissance abordable {brain.upkeep.affordable_army_power === null ? 'illimitée' : formatCompact(brain.upkeep.affordable_army_power)}
          </p>
        </section>
      ) : null}

      <section aria-label="Mémoire">
        <h3 className="field-label m-0 mb-1 text-label">Mémoire</h3>
        <ul className="m-0 list-none space-y-0.5 p-0 text-caption text-amber">
          <li>
            Site de ville réservé : {brain.reserved_city_site ? formatCoordinates(brain.reserved_city_site) : 'aucun'}
          </li>
          <li>
            Menaces (7 jours) : {brain.threats.length === 0
              ? 'aucune'
              : brain.threats.map(threat => `${threat.is_horde ? 'horde' : threat.attacker_name ?? '?'} → ${formatCoordinates(threat.target)} (${formatCompact(threat.strength)})`).join(' · ')}
          </li>
          <li>
            Attaquants : {brain.attackers.length === 0
              ? 'aucun'
              : brain.attackers.map(attacker => `${attacker.name} ×${attacker.attacks}${attacker.captured ? ' (a pris une position)' : ''}`).join(' · ')}
          </li>
          <li>
            Avant-postes abandonnés : {brain.abandoned.length === 0
              ? 'aucun'
              : brain.abandoned.map(entry => `${formatCoordinates(entry.coordinates)} (${entry.reason})`).join(' · ')}
          </li>
        </ul>
      </section>

      <details className="text-caption text-amber-dim">
        <summary className="cursor-pointer text-amber">Dernières décisions ({brain.decisions.length})</summary>
        <ul className="m-0 mt-1 list-none space-y-0.5 p-0">
          {brain.decisions.map((decision, index) => (
            <li key={`${decision.at}-${index}`}>
              <span className={decision.result === 'success' ? 'text-emerald-400' : 'text-amber-dim'}>
                {decision.result === 'success' ? '✓' : '×'}
              </span>{' '}
              <span className="text-amber">{goalName(decision.goal)}</span> — {formatAiLabel(decision.label)}
              {decision.reason ? <span> ({decision.reason})</span> : null}
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}
