import React, { useId, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { radioError, radioInfo } from '#ui/radio/store'
import {
  ACHIEVEMENT_CODES,
  ACHIEVEMENT_TIERS,
  type AchievementCode,
  type AchievementTier,
  type GenericResponse,
} from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { formatDate } from '#helpers/transform'
import { Button } from '#ui/button'
import { ACHIEVEMENT_TIER_LABELS, achievementName, guideStepTitle } from '#objective/translations'

const unwrap = <T,>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

const sectionClass = 'surface-panel space-y-3 p-4'
const headingClass = 'm-0 text-heading text-amber'
const cellClass = 'border-b border-rust/30 px-2 py-1 text-left text-meta'

const ObjectiveStats: React.FC = () => {
  const { token } = useAuth()
  const { data } = useQuery({
    queryKey: [ 'admin', 'objective', 'stats' ],
    queryFn: async () => unwrap(await client.admin.getObjectiveStats(token ?? '')),
    enabled: !!token,
  })
  if (!data) {
    return <p className="m-0 text-meta text-label">Chargement…</p>
  }
  return (
    <div className="grid gap-4 @[72rem]:grid-cols-3">
      <section className={sectionClass}>
        <h3 className={headingClass}>Guide : bloqués à l'étape n</h3>
        <table className="w-full border-collapse">
          <thead className="sr-only">
            <tr><th scope="col">Étape</th><th scope="col">Joueurs</th></tr>
          </thead>
          <tbody>
            {data.guide_funnel.map(entry => (
              <tr key={entry.code}>
                <td className={cellClass}>{entry.index}. {guideStepTitle(entry.code)}</td>
                <td className={`${cellClass} font-mono`}>{entry.players}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className={sectionClass}>
        <h3 className={headingClass}>Tâches (7 jours)</h3>
        <table className="w-full border-collapse">
          <thead className="sr-only">
            <tr><th scope="col">Tâche</th><th scope="col">Réalisées / attribuées</th></tr>
          </thead>
          <tbody>
            {data.task_completion.map(entry => (
              <tr key={entry.code}>
                <td className={cellClass}>{entry.code}</td>
                <td className={`${cellClass} font-mono`}>
                  {entry.completed} / {entry.assigned} ({entry.assigned ? Math.round(entry.completed / entry.assigned * 100) : 0} %)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className={sectionClass}>
        <h3 className={headingClass}>Succès par palier</h3>
        <table className="w-full border-collapse">
          <thead className="sr-only">
            <tr><th scope="col">Succès</th><th scope="col">Joueurs</th></tr>
          </thead>
          <tbody>
            {data.achievement_holders.map(entry => (
              <tr key={`${entry.code}-${entry.tier}`}>
                <td className={cellClass}>{achievementName(entry.code)} · {ACHIEVEMENT_TIER_LABELS[entry.tier]}</td>
                <td className={`${cellClass} font-mono`}>{entry.players}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

/** `/admin/objectives` (slice 052): one player's counters, objectives and achievements, fixes, server-wide stats. */
export const AdminObjectivesPage: React.FC = () => {
  const { token } = useAuth()
  const nameId = useId()
  const [ name, setName ] = useState('')
  const [ searched, setSearched ] = useState('')
  const [ code, setCode ] = useState<AchievementCode>(ACHIEVEMENT_CODES[0])
  const [ tier, setTier ] = useState<AchievementTier>('bronze')

  const player = useQuery({
    queryKey: [ 'admin', 'objective', 'player', searched ],
    queryFn: async () => unwrap(await client.admin.getObjectivePlayer(token ?? '', { name: searched })),
    enabled: !!token && !!searched,
    retry: false,
  })

  const action = useMutation({
    mutationFn: async (run: () => Promise<GenericResponse<unknown>>) => unwrap(await run()),
    onSuccess: () => {
      radioInfo('Action effectuée')
      void player.refetch()
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
  const run = (call: (token: string) => Promise<GenericResponse<unknown>>) => token && action.mutate(() => call(token))

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
      <h2 className="m-0 text-page text-amber">Objectifs</h2>

      <section className={sectionClass}>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={event => {
            event.preventDefault()
            setSearched(name.trim())
          }}
        >
          <div className="space-y-1">
            <label htmlFor={nameId} className="field-label">Joueur</label>
            <div className="w-64">
              <input id={nameId} className="field-input" value={name} onChange={event => setName(event.target.value)} />
            </div>
          </div>
          <Button type="submit">Afficher</Button>
          <Button variant="ghost" onClick={() => run(t => client.admin.recomputeObjectives(t, { rebuild_counters: true }))}>
            Recalculer tout le serveur
          </Button>
        </form>
        {player.isError ? <p className="m-0 text-meta text-danger">{translateError(player.error.message)}</p> : null}
      </section>

      {player.data ? (
        <section className={sectionClass}>
          <h3 className={headingClass}>{player.data.player.name}</h3>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => run(t => client.admin.recomputeObjectives(t, { player_name: searched, rebuild_counters: true }))}>
              Recalculer
            </Button>
            <Button variant="ghost" onClick={() => run(t => client.admin.resetObjectiveTasks(t, { player_name: searched }))}>
              Réinitialiser les tâches
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-56">
              <select aria-label="Succès" className="field-input" value={code} onChange={event => setCode(event.target.value as AchievementCode)}>
                {ACHIEVEMENT_CODES.map(candidate => <option key={candidate} value={candidate}>{achievementName(candidate)}</option>)}
              </select>
            </div>
            <div className="w-32">
              <select aria-label="Palier" className="field-input" value={tier} onChange={event => setTier(event.target.value as AchievementTier)}>
                {ACHIEVEMENT_TIERS.map(candidate => <option key={candidate} value={candidate}>{ACHIEVEMENT_TIER_LABELS[candidate]}</option>)}
              </select>
            </div>
            <Button variant="ghost" onClick={() => run(t => client.admin.grantAchievement(t, { player_name: searched, code, tier }))}>
              Accorder le succès
            </Button>
          </div>

          <h4 className="m-0 text-body font-semibold text-amber">Compteurs</h4>
          <ul className="m-0 grid list-none grid-cols-2 gap-1 p-0 @[72rem]:grid-cols-4">
            {Object.entries(player.data.counters).map(([ key, value ]) => (
              <li key={key} className="text-meta text-ink"><span className="text-label">{key}</span> <span className="font-mono">{value}</span></li>
            ))}
          </ul>

          <h4 className="m-0 text-body font-semibold text-amber">Objectifs</h4>
          <table className="w-full border-collapse">
            <thead className="sr-only">
              <tr><th scope="col">Type</th><th scope="col">Code</th><th scope="col">État</th><th scope="col">Progression</th><th scope="col">Attribué le</th></tr>
            </thead>
            <tbody>
              {player.data.objectives.map(row => (
                <tr key={row.id}>
                  <td className={cellClass}>{row.kind}</td>
                  <td className={cellClass}>{row.code}{row.period_key ? ` (${row.period_key})` : ''}</td>
                  <td className={cellClass}>{row.status}{row.backfilled ? ' · rattrapé' : ''}</td>
                  <td className={`${cellClass} font-mono`}>{row.baseline} → {row.target}</td>
                  <td className={cellClass}>{formatDate(row.assigned_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h4 className="m-0 text-body font-semibold text-amber">Succès</h4>
          <ul className="m-0 list-none space-y-0.5 p-0">
            {player.data.achievements.map(row => (
              <li key={`${row.code}-${row.tier}`} className="text-meta text-ink">
                {achievementName(row.code)} · {ACHIEVEMENT_TIER_LABELS[row.tier]} · {formatDate(row.earned_at)}{row.backfilled ? ' · rattrapé' : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ObjectiveStats />
    </div>
  )
}
