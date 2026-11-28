import React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { radioError, radioInfo } from '#ui/radio/store'
import type { GenericResponse } from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { formatDate } from '#helpers/transform'
import { Button } from '#ui/button'
import { JOB_STATUS_LABELS } from '#guild/translations'

const unwrap = <T,>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

const cellClass = 'border-b border-rust/30 px-2 py-1 text-left text-meta align-top'

const adminGuildKeys = [ 'admin', 'guilds' ] as const

/** « Guildes » on the operator console (slice 056): members, boosts, cooldowns, open and taken jobs. */
export const AdminGuildsPage: React.FC = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery({
    queryKey: adminGuildKeys,
    queryFn: async () => unwrap(await client.admin.getGuilds(token ?? '')),
    enabled: !!token,
  })
  const action = useMutation({
    mutationFn: async (run: () => Promise<GenericResponse<{ ok: true }>>) => unwrap(await run()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminGuildKeys })
      radioInfo('Fait')
    },
    onError: (err: Error) => radioError(translateError(err.message)),
  })
  if (isPending || !data) return <p className="m-0 text-meta text-label">Chargement…</p>
  return (
    <section className="space-y-5">
      <h1 className="m-0 text-page text-amber">Guildes</h1>
      <section className="space-y-2">
        <h2 className="m-0 text-title text-amber">Membres ({data.members.length})</h2>
        <table className="w-full border-collapse">
          <thead><tr>{[ 'Joueur', 'Faction', 'Guilde', 'Depuis', 'Élan', 'Changements', 'Pénalités', 'Livrées / manquées', '' ].map(head => <th key={head} className={cellClass}>{head}</th>)}</tr></thead>
          <tbody>
            {data.members.map(member => (
              <tr key={member.player_id}>
                <td className={cellClass}>{member.name}</td>
                <td className={cellClass}>{member.faction_code}</td>
                <td className={cellClass}>{member.guild_code}</td>
                <td className={cellClass}>{member.joined_at ? formatDate(member.joined_at) : '—'}</td>
                <td className={cellClass}>{member.boost_steps}</td>
                <td className={cellClass}>{member.change_count}</td>
                <td className={cellClass}>{member.strikes}{member.ban_until ? ` · suspendu jusqu’au ${formatDate(member.ban_until)}` : ''}</td>
                <td className={cellClass}>{member.delivered} / {member.failed}</td>
                <td className={cellClass}>
                  <Button variant="ghost" onClick={() => action.mutate(() => client.admin.guildPlayerAction(token ?? '', member.player_id, 'clear-strikes'))}>Effacer les pénalités</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="space-y-2">
        <h2 className="m-0 text-title text-amber">Hors guilde, à surveiller</h2>
        <table className="w-full border-collapse">
          <thead><tr>{[ 'Joueur', 'Changements', 'Attente jusqu’au', 'Pénalités', '' ].map(head => <th key={head} className={cellClass}>{head}</th>)}</tr></thead>
          <tbody>
            {data.watched.map(entry => (
              <tr key={entry.player_id}>
                <td className={cellClass}>{entry.name}</td>
                <td className={cellClass}>{entry.change_count}</td>
                <td className={cellClass}>{entry.cooldown_ends_at ? formatDate(entry.cooldown_ends_at) : '—'}</td>
                <td className={cellClass}>{entry.strikes}</td>
                <td className={cellClass}>
                  <span className="flex gap-1">
                    <Button variant="ghost" onClick={() => action.mutate(() => client.admin.guildPlayerAction(token ?? '', entry.player_id, 'reset-cooldown'))}>Lever l’attente</Button>
                    <Button variant="ghost" onClick={() => action.mutate(() => client.admin.guildPlayerAction(token ?? '', entry.player_id, 'clear-strikes'))}>Effacer les pénalités</Button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="space-y-2">
        <h2 className="m-0 text-title text-amber">Commandes ouvertes et prises ({data.jobs.length})</h2>
        <table className="w-full border-collapse">
          <thead><tr>{[ 'Service', 'Faction', 'Demandeur', 'Membre', 'État', 'Récompense', 'Échéance', '' ].map(head => <th key={head} className={cellClass}>{head}</th>)}</tr></thead>
          <tbody>
            {data.jobs.map(job => (
              <tr key={job.id}>
                <td className={cellClass}>{job.service_name}</td>
                <td className={cellClass}>{job.faction_code}</td>
                <td className={cellClass}>{job.requester.name}</td>
                <td className={cellClass}>{job.taker?.name ?? '—'}</td>
                <td className={cellClass}>{JOB_STATUS_LABELS[job.status]}</td>
                <td className={cellClass}>{job.reward_water.toLocaleString('fr-FR')}</td>
                <td className={cellClass}>{job.deadline_at ? formatDate(job.deadline_at) : '—'}</td>
                <td className={cellClass}>
                  <span className="flex gap-1">
                    <Button variant="ghost" onClick={() => action.mutate(() => client.admin.guildJobAction(token ?? '', job.id, 'fail'))}>Faire échouer</Button>
                    <Button variant="ghost" onClick={() => action.mutate(() => client.admin.guildJobAction(token ?? '', job.id, 'refund'))}>Rembourser</Button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </section>
  )
}
