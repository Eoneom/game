import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { radioError, radioInfo } from '#ui/radio/store'
import type { AdminRelicCopy, GenericResponse } from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { formatDate } from '#helpers/transform'
import { Button } from '#ui/button'

const unwrap = <T,>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

const STATE_LABELS: Record<AdminRelicCopy['state'], string> = {
  unclaimed: 'Libre',
  reserved: 'En reconstitution',
  held: 'Détenue',
  in_transit: 'En transfert',
}

const cellClass = 'border-b border-rust/30 px-2 py-1 text-left text-meta align-top'

const adminRelicKeys = [ 'admin', 'relics' ] as const

/** Assign an unclaimed copy to a city (limits ignored, logged). */
const AssignForm: React.FC<{ copy: AdminRelicCopy, onAssign: (city_id: string) => void }> = ({ copy, onAssign }) => {
  const [ cityId, setCityId ] = useState('')
  if (copy.state !== 'unclaimed') return null
  return (
    <span className="flex items-center gap-1">
      <span className="w-48">
        <input aria-label="Identifiant de ville" className="field-input" placeholder="id de ville" value={cityId} onChange={event => setCityId(event.target.value.trim())} />
      </span>
      <Button variant="ghost" disabled={!cityId} onClick={() => onAssign(cityId)}>Attribuer</Button>
    </span>
  )
}

/** « Reliques » on the operator console (slice 050): the 18 copies, their holders and the support actions. */
export const AdminRelicsPage: React.FC = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const { data, isPending } = useQuery({
    queryKey: adminRelicKeys,
    queryFn: async () => unwrap(await client.admin.getRelics(token ?? '')),
    enabled: !!token,
  })
  const action = useMutation({
    mutationFn: async ({ copy_id, kind, city_id }: { copy_id: string, kind: 'release' | 'reset' | 'awaken' | 'assign', city_id?: string }) => unwrap(kind === 'assign'
      ? await client.admin.assignRelic(token ?? '', copy_id, { city_id: city_id ?? '' })
      : await client.admin.relicAction(token ?? '', copy_id, kind)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminRelicKeys })
      radioInfo('Exemplaire mis à jour')
    },
    onError: (error: Error) => {
      radioError(translateError(error.message))
    },
  })

  return (
    <section className="surface-panel space-y-3 overflow-auto p-4">
      <h2 className="m-0 text-heading text-amber">Reliques</h2>
      {isPending && <p className="m-0 text-meta text-label">Chargement…</p>}
      {data && (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={cellClass}>Relique</th>
              <th className={cellClass}>État</th>
              <th className={cellClass}>Détenteur</th>
              <th className={cellClass}>Ville</th>
              <th className={cellClass}>Recharges, effets, études</th>
              <th className={cellClass}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.copies.map(copy => (
              <tr key={copy.id}>
                <td className={cellClass}>{copy.relic_name} #{copy.copy_index}{copy.dormant ? ' · en sommeil' : ''}</td>
                <td className={cellClass}>
                  {STATE_LABELS[copy.state]}
                  {copy.acquired_via ? ` (${copy.acquired_via})` : ''}
                  {copy.rebuild_finishes_at ? ` · fin ${formatDate(copy.rebuild_finishes_at)}` : ''}
                  {copy.transit_arrive_at ? ` · arrivée ${formatDate(copy.transit_arrive_at)}` : ''}
                </td>
                <td className={cellClass}>{copy.holder?.name ?? '—'}</td>
                <td className={cellClass}>{copy.city ? `${copy.city.name} (${copy.city.coordinates.x}, ${copy.city.coordinates.y})` : '—'}</td>
                <td className={cellClass}>
                  {Object.entries(copy.cooldowns).map(([ power, until ]) => <div key={power}>{power} : {formatDate(until)}</div>)}
                  {copy.active_effects.map(effect => <div key={effect.power_id}>{effect.power_id} actif jusqu&apos;au {formatDate(effect.ends_at)}</div>)}
                  {copy.study && <div>{copy.study.kind === 'awaken' ? 'Éveil' : 'Étude'} : {formatDate(copy.study.finishes_at)}</div>}
                </td>
                <td className={cellClass}>
                  <span className="flex flex-wrap gap-1">
                    {copy.state !== 'unclaimed' && <Button variant="danger" onClick={() => action.mutate({ copy_id: copy.id, kind: 'release' })}>Disperser</Button>}
                    <Button variant="ghost" onClick={() => action.mutate({ copy_id: copy.id, kind: 'reset' })}>Réinitialiser</Button>
                    {copy.dormant && <Button variant="ghost" onClick={() => action.mutate({ copy_id: copy.id, kind: 'awaken' })}>Éveiller</Button>}
                    <AssignForm copy={copy} onAssign={city_id => action.mutate({ copy_id: copy.id, kind: 'assign', city_id })} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
